#ifndef UTILS_H
#define UTILS_H

#include <vector>
#include <string>
#include <random>
#include <cmath>

struct Coord3D {
    double x, y, z;
    Coord3D() : x(0), y(0), z(0) {}
    Coord3D(double x_, double y_, double z_) : x(x_), y(y_), z(z_) {}
};

inline double distance(const Coord3D& a, const Coord3D& b) {
    double dx = a.x - b.x;
    double dy = a.y - b.y;
    double dz = a.z - b.z;
    return std::sqrt(dx*dx + dy*dy + dz*dz);
}

std::string generate_random_string(size_t length);

#endif
