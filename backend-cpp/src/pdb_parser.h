#ifndef PDB_PARSER_H
#define PDB_PARSER_H

#include <vector>
#include <string>
#include "utils.h"

class PDBParser {
public:
    explicit PDBParser(const std::string& filename);
    
    std::vector<Coord3D> get_calpha_coordinates() const;
    std::vector<std::string> get_residue_names() const;
    std::vector<int> get_residue_numbers() const;
    size_t get_n_residues() const { return n_residues_; }
    
private:
    void parse(const std::string& filename);
    
    std::vector<Coord3D> calpha_coords_;
    std::vector<std::string> residue_names_;
    std::vector<int> residue_numbers_;
    size_t n_residues_;
};

#endif
