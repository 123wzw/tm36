#define CROW_MAIN
#include <crow.h>
#include <fstream>
#include <sstream>
#include <vector>
#include <string>
#include <filesystem>
#include <chrono>
#include <omp.h>

#include "pdb_parser.h"
#include "xtc_parser.h"
#include "contact_map.h"
#include "pca_analysis.h"
#include "fes_calculator.h"
#include "utils.h"

namespace fs = std::filesystem;

std::string save_uploaded_file(const crow::multipart::part& part, const std::string& suffix) {
    std::string temp_dir = fs::temp_directory_path().string();
    std::string filename = temp_dir + "/protein_upload_" + generate_random_string(16) + suffix;
    
    std::ofstream ofs(filename, std::ios::binary);
    ofs.write(part.body.c_str(), part.body.size());
    ofs.close();
    
    return filename;
}

int main() {
    crow::SimpleApp app;
    
    CROW_ROUTE(app, "/")([](){
        return "Protein Analysis C++ Service";
    });
    
    CROW_ROUTE(app, "/health")([](){
        crow::json::wvalue response;
        response["status"] = "healthy";
        return response;
    });
    
    CROW_ROUTE(app, "/contact-map").methods("POST"_method)([](const crow::request& req){
        try {
            crow::multipart::message msg(req);
            
            std::string topology_path;
            std::string trajectory_path;
            int frame = 0;
            double cutoff = 8.0;
            
            for (const auto& part : msg.parts) {
                if (part.name == "topology") {
                    topology_path = save_uploaded_file(part, ".pdb");
                } else if (part.name == "trajectory") {
                    trajectory_path = save_uploaded_file(part, ".xtc");
                } else if (part.name == "frame") {
                    frame = std::stoi(part.body);
                } else if (part.name == "cutoff") {
                    cutoff = std::stod(part.body);
                }
            }
            
            PDBParser pdb(topology_path);
            auto coords = pdb.get_calpha_coordinates();
            
            XTCParser xtc(trajectory_path);
            if (xtc.get_n_frames() > 0 && frame < xtc.get_n_frames()) {
                xtc.read_frame(frame, coords);
            }
            
            auto start_time = std::chrono::high_resolution_clock::now();
            
            ContactMapCalculator cm_calc(coords, cutoff);
            auto contact_map = cm_calc.compute();
            
            auto end_time = std::chrono::high_resolution_clock::now();
            double duration_ms = std::chrono::duration<double, std::milli>(end_time - start_time).count();
            
            size_t n = coords.size();
            size_t total_pairs = n * (n - 1) / 2;
            size_t contacts_count = contact_map.size();
            
            crow::json::wvalue response;
            response["n_residues"] = n;
            response["cutoff"] = cutoff;
            response["frame"] = frame;
            response["n_contacts"] = contacts_count;
            
            std::vector<crow::json::wvalue> contacts_json;
            contacts_json.reserve(contacts_count);
            for (const auto& pair : contact_map) {
                crow::json::wvalue contact;
                contact["i"] = pair.first;
                contact["j"] = pair.second;
                contacts_json.push_back(std::move(contact));
            }
            response["contacts"] = std::move(contacts_json);
            
            if (n <= 2000) {
                std::vector<double> distances_flat;
                distances_flat.reserve(n * n);
                auto dist_matrix = cm_calc.get_distance_matrix();
                for (const auto& row : dist_matrix) {
                    distances_flat.insert(distances_flat.end(), row.begin(), row.end());
                }
                response["distance_matrix"] = std::move(distances_flat);
            }
            
            crow::json::wvalue perf_stats;
            perf_stats["computation_time_ms"] = duration_ms;
            perf_stats["total_pairs_checked"] = total_pairs;
            perf_stats["contacts_found"] = contacts_count;
            perf_stats["threads_used"] = omp_get_max_threads();
            perf_stats["memory_usage_mb"] = static_cast<double>(cm_calc.get_memory_usage()) / (1024.0 * 1024.0);
            perf_stats["algorithm"] = (n > 2000) ? "blocked_parallel" : "full_matrix_parallel";
            perf_stats["pairs_per_second"] = static_cast<double>(total_pairs) / (duration_ms / 1000.0);
            response["performance"] = std::move(perf_stats);
            
            fs::remove(topology_path);
            fs::remove(trajectory_path);
            
            return response;
            
        } catch (const std::exception& e) {
            return crow::response(500, e.what());
        }
    });
    
    CROW_ROUTE(app, "/pca").methods("POST"_method)([](const crow::request& req){
        try {
            crow::multipart::message msg(req);
            
            std::string topology_path;
            std::string trajectory_path;
            int n_components = 2;
            std::string selection = "name CA";
            
            for (const auto& part : msg.parts) {
                if (part.name == "topology") {
                    topology_path = save_uploaded_file(part, ".pdb");
                } else if (part.name == "trajectory") {
                    trajectory_path = save_uploaded_file(part, ".xtc");
                } else if (part.name == "n_components") {
                    n_components = std::stoi(part.body);
                } else if (part.name == "selection") {
                    selection = part.body;
                }
            }
            
            PDBParser pdb(topology_path);
            auto ref_coords = pdb.get_calpha_coordinates();
            
            XTCParser xtc(trajectory_path);
            int n_frames = xtc.get_n_frames();
            int n_atoms = ref_coords.size();
            
            std::vector<std::vector<Coord3D>> trajectory_coords(n_frames, ref_coords);
            for (int i = 0; i < n_frames; ++i) {
                xtc.read_frame(i, trajectory_coords[i]);
            }
            
            PCAAnalysis pca(n_components);
            auto result = pca.fit_transform(trajectory_coords);
            
            crow::json::wvalue response;
            response["n_components"] = n_components;
            response["n_frames"] = n_frames;
            response["n_atoms"] = n_atoms;
            
            std::vector<std::vector<double>> projections_2d;
            for (int i = 0; i < n_frames; ++i) {
                std::vector<double> row(n_components);
                for (int j = 0; j < n_components; ++j) {
                    row[j] = result.projections(i, j);
                }
                projections_2d.push_back(row);
            }
            response["projections"] = projections_2d;
            
            std::vector<double> eigenvalues(result.eigenvalues.data(), 
                                          result.eigenvalues.data() + result.eigenvalues.size());
            response["eigenvalues"] = eigenvalues;
            
            std::vector<double> variance_ratio(result.variance_ratio.data(),
                                             result.variance_ratio.data() + result.variance_ratio.size());
            response["variance_ratio"] = variance_ratio;
            
            fs::remove(topology_path);
            fs::remove(trajectory_path);
            
            return response;
            
        } catch (const std::exception& e) {
            return crow::response(500, e.what());
        }
    });
    
    CROW_ROUTE(app, "/fes").methods("POST"_method)([](const crow::request& req){
        try {
            crow::multipart::message msg(req);
            
            std::string topology_path;
            std::string trajectory_path;
            int n_bins = 50;
            double temperature = 300.0;
            
            for (const auto& part : msg.parts) {
                if (part.name == "topology") {
                    topology_path = save_uploaded_file(part, ".pdb");
                } else if (part.name == "trajectory") {
                    trajectory_path = save_uploaded_file(part, ".xtc");
                } else if (part.name == "n_bins") {
                    n_bins = std::stoi(part.body);
                } else if (part.name == "temperature") {
                    temperature = std::stod(part.body);
                }
            }
            
            PDBParser pdb(topology_path);
            auto ref_coords = pdb.get_calpha_coordinates();
            
            XTCParser xtc(trajectory_path);
            int n_frames = xtc.get_n_frames();
            
            std::vector<std::vector<Coord3D>> trajectory_coords(n_frames, ref_coords);
            for (int i = 0; i < n_frames; ++i) {
                xtc.read_frame(i, trajectory_coords[i]);
            }
            
            PCAAnalysis pca(2);
            auto pca_result = pca.fit_transform(trajectory_coords);
            
            FESCalculator fes(n_bins, temperature);
            auto fes_result = fes.compute_2d(pca_result.projections);
            
            crow::json::wvalue response;
            response["n_bins"] = n_bins;
            response["temperature"] = temperature;
            
            std::vector<double> fes_flat;
            for (int i = 0; i < n_bins; ++i) {
                for (int j = 0; j < n_bins; ++j) {
                    fes_flat.push_back(fes_result.fes(i, j));
                }
            }
            response["fes"] = fes_flat;
            
            std::vector<double> x_edges(fes_result.x_edges.begin(), fes_result.x_edges.end());
            std::vector<double> y_edges(fes_result.y_edges.begin(), fes_result.y_edges.end());
            response["x_edges"] = x_edges;
            response["y_edges"] = y_edges;
            
            response["min_free_energy"] = fes_result.min_fes;
            response["max_free_energy"] = fes_result.max_fes;
            
            fs::remove(topology_path);
            fs::remove(trajectory_path);
            
            return response;
            
        } catch (const std::exception& e) {
            return crow::response(500, e.what());
        }
    });
    
    app.port(8080).multithreaded().run();
    
    return 0;
}
