#include "pdb_parser.h"
#include <fstream>
#include <sstream>
#include <stdexcept>

PDBParser::PDBParser(const std::string& filename) : n_residues_(0) {
    parse(filename);
}

void PDBParser::parse(const std::string& filename) {
    std::ifstream file(filename);
    if (!file.is_open()) {
        throw std::runtime_error("Could not open PDB file: " + filename);
    }
    
    std::string line;
    int last_resid = -1;
    
    while (std::getline(file, line)) {
        if (line.substr(0, 4) != "ATOM") continue;
        
        std::string atom_name = line.substr(12, 4);
        atom_name.erase(0, atom_name.find_first_not_of(' '));
        atom_name.erase(atom_name.find_last_not_of(' ') + 1);
        
        if (atom_name != "CA") continue;
        
        std::string resname = line.substr(17, 3);
        int resid = std::stoi(line.substr(22, 4));
        
        if (resid == last_resid) continue;
        last_resid = resid;
        
        double x = std::stod(line.substr(30, 8));
        double y = std::stod(line.substr(38, 8));
        double z = std::stod(line.substr(46, 8));
        
        calpha_coords_.emplace_back(x, y, z);
        residue_names_.push_back(resname);
        residue_numbers_.push_back(resid);
    }
    
    n_residues_ = calpha_coords_.size();
}

std::vector<Coord3D> PDBParser::get_calpha_coordinates() const {
    return calpha_coords_;
}

std::vector<std::string> PDBParser::get_residue_names() const {
    return residue_names_;
}

std::vector<int> PDBParser::get_residue_numbers() const {
    return residue_numbers_;
}
