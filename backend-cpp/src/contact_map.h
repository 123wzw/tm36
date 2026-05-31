#ifndef CONTACT_MAP_H
#define CONTACT_MAP_H

#include <vector>
#include <utility>
#include <cstdint>
#include "utils.h"

class ContactMapCalculator {
public:
    ContactMapCalculator(const std::vector<Coord3D>& coords, double cutoff = 8.0);
    
    std::vector<std::pair<int, int>> compute();
    
    std::vector<std::vector<double>> get_distance_matrix() const { return distance_matrix_; }
    
    std::vector<uint8_t> compute_contact_mask();
    
    size_t get_memory_usage() const;
    
private:
    void compute_distance_matrix_parallel();
    void compute_contacts_blocked(int block_size = 1000);
    
    std::vector<Coord3D> coords_;
    double cutoff_;
    size_t n_residues_;
    std::vector<std::vector<double>> distance_matrix_;
    std::vector<std::pair<int, int>> contacts_;
    std::vector<uint8_t> contact_mask_;
};

#endif
