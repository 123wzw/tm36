#include "xtc_parser.h"
#include <stdexcept>
#include <cstring>
#include <cmath>

XTCParser::XTCParser(const std::string& filename) 
    : filename_(filename), n_frames_(0), n_atoms_(0) {
    
    file_.open(filename, std::ios::binary);
    if (!file_.is_open()) {
        throw std::runtime_error("Could not open XTC file: " + filename);
    }
    
    XTCHeader header;
    while (file_.read(reinterpret_cast<char*>(&header), sizeof(header))) {
        if (header.magic != 1995) {
            break;
        }
        
        if (n_frames_ == 0) {
            n_atoms_ = header.n_atoms;
        }
        
        frame_offsets_.push_back(file_.tellg() - std::streamoff(sizeof(header)));
        file_.seekg(header.n_bytes, std::ios::cur);
        n_frames_++;
    }
    
    file_.clear();
}

XTCParser::~XTCParser() {
    if (file_.is_open()) {
        file_.close();
    }
}

void XTCParser::read_frame(int frame_idx, std::vector<Coord3D>& coords) {
    if (frame_idx < 0 || frame_idx >= n_frames_) {
        throw std::out_of_range("Frame index out of range");
    }
    
    file_.seekg(frame_offsets_[frame_idx]);
    read_xtc_frame(file_, coords);
}

void XTCParser::read_xtc_frame(std::ifstream& file, std::vector<Coord3D>& coords) {
    XTCHeader header;
    file.read(reinterpret_cast<char*>(&header), sizeof(header));
    
    std::vector<char> compressed(header.n_bytes);
    file.read(compressed.data(), header.n_bytes);
    
    coords.resize(header.n_atoms);
    decompress_xtc(compressed.data(), header.n_bytes, coords, header.n_atoms);
}

void XTCParser::decompress_xtc(const char* compressed, int compressed_size,
                                std::vector<Coord3D>& coords, int n_atoms) {
    const int* int_data = reinterpret_cast<const int*>(compressed);
    int pos = 0;
    
    float precision = *reinterpret_cast<const float*>(&int_data[pos++]);
    int minint[3] = { int_data[pos++], int_data[pos++], int_data[pos++] };
    int range = int_data[pos++];
    int smallidx = int_data[pos++];
    
    float inv_precision = 1.0f / precision;
    float minval[3] = { 
        minint[0] * inv_precision,
        minint[1] * inv_precision,
        minint[2] * inv_precision
    };
    
    int coord_idx = 0;
    int bits_used = 0;
    unsigned int buffer = 0;
    
    int num_small = smallidx;
    int bits_small = 0;
    int temp = 1;
    while (temp < range + 1) {
        temp *= 2;
        bits_small++;
    }
    
    const unsigned char* byte_data = reinterpret_cast<const unsigned char*>(&int_data[pos]);
    int byte_pos = 0;
    
    auto read_bits = [&](int n_bits) -> int {
        while (bits_used < n_bits) {
            buffer <<= 8;
            buffer |= byte_data[byte_pos++];
            bits_used += 8;
        }
        int result = (buffer >> (bits_used - n_bits)) & ((1 << n_bits) - 1);
        bits_used -= n_bits;
        return result;
    };
    
    for (int i = 0; i < num_small && coord_idx < n_atoms; ++i) {
        int ix = read_bits(bits_small);
        int iy = read_bits(bits_small);
        int iz = read_bits(bits_small);
        
        coords[coord_idx].x = (ix + minint[0]) * inv_precision;
        coords[coord_idx].y = (iy + minint[1]) * inv_precision;
        coords[coord_idx].z = (iz + minint[2]) * inv_precision;
        coord_idx++;
    }
    
    while (coord_idx < n_atoms) {
        if (read_bits(1) == 0) {
            coords[coord_idx] = coords[coord_idx - 1];
            coord_idx++;
        } else {
            int dx = read_bits(5) - 16;
            int dy = read_bits(5) - 16;
            int dz = read_bits(5) - 16;
            
            coords[coord_idx].x = coords[coord_idx - 1].x + dx * inv_precision;
            coords[coord_idx].y = coords[coord_idx - 1].y + dy * inv_precision;
            coords[coord_idx].z = coords[coord_idx - 1].z + dz * inv_precision;
            coord_idx++;
        }
    }
}
