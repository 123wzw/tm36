#ifndef XTC_PARSER_H
#define XTC_PARSER_H

#include <vector>
#include <string>
#include <fstream>
#include "utils.h"

#pragma pack(push, 1)
struct XTCHeader {
    int magic;
    int n_atoms;
    int step;
    float time;
    int n_bytes;
};
#pragma pack(pop)

class XTCParser {
public:
    explicit XTCParser(const std::string& filename);
    ~XTCParser();
    
    void read_frame(int frame_idx, std::vector<Coord3D>& coords);
    int get_n_frames() const { return n_frames_; }
    int get_n_atoms() const { return n_atoms_; }
    
private:
    void read_xtc_frame(std::ifstream& file, std::vector<Coord3D>& coords);
    void decompress_xtc(const char* compressed, int compressed_size, 
                       std::vector<Coord3D>& coords, int n_atoms);
    
    std::ifstream file_;
    std::vector<std::streampos> frame_offsets_;
    int n_frames_;
    int n_atoms_;
    std::string filename_;
};

#endif
