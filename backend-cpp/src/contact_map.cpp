#include "contact_map.h"
#include <omp.h>
#include <cmath>
#include <cstring>
#include <algorithm>
#include <iostream>

ContactMapCalculator::ContactMapCalculator(const std::vector<Coord3D>& coords, double cutoff)
    : coords_(coords), cutoff_(cutoff), n_residues_(coords.size()) {
}

size_t ContactMapCalculator::get_memory_usage() const {
    size_t mem = 0;
    mem += coords_.capacity() * sizeof(Coord3D);
    mem += distance_matrix_.capacity() * sizeof(std::vector<double>);
    for (const auto& row : distance_matrix_) {
        mem += row.capacity() * sizeof(double);
    }
    mem += contacts_.capacity() * sizeof(std::pair<int, int>);
    mem += contact_mask_.capacity() * sizeof(uint8_t);
    return mem;
}

void ContactMapCalculator::compute_distance_matrix_parallel() {
    const size_t n = n_residues_;
    const double cutoff_sq = cutoff_ * cutoff_;
    
    contact_mask_.resize(n * n, 0);
    
    const Coord3D* coords_ptr = coords_.data();
    uint8_t* mask_ptr = contact_mask_.data();
    
    #pragma omp parallel for schedule(dynamic, 64)
    for (size_t i = 0; i < n; ++i) {
        const double xi = coords_ptr[i].x;
        const double yi = coords_ptr[i].y;
        const double zi = coords_ptr[i].z;
        
        for (size_t j = i + 1; j < n; ++j) {
            const double dx = xi - coords_ptr[j].x;
            const double dy = yi - coords_ptr[j].y;
            const double dz = zi - coords_ptr[j].z;
            
            const double dist_sq = dx*dx + dy*dy + dz*dz;
            
            if (dist_sq <= cutoff_sq) {
                const size_t idx = i * n + j;
                const size_t idx_sym = j * n + i;
                mask_ptr[idx] = 1;
                mask_ptr[idx_sym] = 1;
            }
        }
    }
}

void ContactMapCalculator::compute_contacts_blocked(int block_size) {
    const size_t n = n_residues_;
    const double cutoff_sq = cutoff_ * cutoff_;
    
    contacts_.reserve(n * 10);
    
    const Coord3D* __restrict__ coords_ptr = coords_.data();
    
    #pragma omp parallel
    {
        std::vector<std::pair<int, int>> local_contacts;
        local_contacts.reserve(n * 10 / omp_get_max_threads());
        
        #pragma omp for schedule(dynamic)
        for (size_t bi = 0; bi < n; bi += block_size) {
            const size_t bi_end = std::min(bi + block_size, n);
            
            for (size_t bj = bi + 1; bj < n; bj += block_size) {
                const size_t bj_end = std::min(bj + block_size, n);
                
                for (size_t i = bi; i < bi_end; ++i) {
                    const double xi = coords_ptr[i].x;
                    const double yi = coords_ptr[i].y;
                    const double zi = coords_ptr[i].z;
                    
                    const size_t j_start = (bj == bi + 1) ? i + 1 : bj;
                    
                    for (size_t j = j_start; j < bj_end; ++j) {
                        const double dx = xi - coords_ptr[j].x;
                        const double dy = yi - coords_ptr[j].y;
                        const double dz = zi - coords_ptr[j].z;
                        
                        const double dist_sq = dx*dx + dy*dy + dz*dz;
                        
                        if (dist_sq <= cutoff_sq) {
                            local_contacts.emplace_back(static_cast<int>(i), static_cast<int>(j));
                        }
                    }
                }
            }
        }
        
        #pragma omp critical
        {
            contacts_.insert(contacts_.end(), local_contacts.begin(), local_contacts.end());
        }
    }
    
    std::sort(contacts_.begin(), contacts_.end());
}

std::vector<uint8_t> ContactMapCalculator::compute_contact_mask() {
    compute_distance_matrix_parallel();
    return contact_mask_;
}

std::vector<std::pair<int, int>> ContactMapCalculator::compute() {
    contacts_.clear();
    
    if (n_residues_ <= 2000) {
        distance_matrix_.resize(n_residues_, std::vector<double>(n_residues_, 0.0));
        
        const Coord3D* __restrict__ coords_ptr = coords_.data();
        double* __restrict__ dist_row_ptr = nullptr;
        
        #pragma omp parallel for private(dist_row_ptr) schedule(dynamic, 32)
        for (size_t i = 0; i < n_residues_; ++i) {
            dist_row_ptr = distance_matrix_[i].data();
            const double xi = coords_ptr[i].x;
            const double yi = coords_ptr[i].y;
            const double zi = coords_ptr[i].z;
            
            for (size_t j = i + 1; j < n_residues_; ++j) {
                const double dx = xi - coords_ptr[j].x;
                const double dy = yi - coords_ptr[j].y;
                const double dz = zi - coords_ptr[j].z;
                
                const double dist = std::sqrt(dx*dx + dy*dy + dz*dz);
                dist_row_ptr[j] = dist;
                distance_matrix_[j][i] = dist;
            }
        }
        
        const double cutoff = cutoff_;
        #pragma omp parallel for schedule(dynamic, 64)
        for (size_t i = 0; i < n_residues_; ++i) {
            const double* row = distance_matrix_[i].data();
            for (size_t j = i + 2; j < n_residues_; ++j) {
                if (row[j] <= cutoff) {
                    #pragma omp critical
                    contacts_.emplace_back(static_cast<int>(i), static_cast<int>(j));
                }
            }
        }
    } else {
        compute_contacts_blocked(std::min(1000, static_cast<int>(std::sqrt(n_residues_ * 10))));
    }
    
    return contacts_;
}
