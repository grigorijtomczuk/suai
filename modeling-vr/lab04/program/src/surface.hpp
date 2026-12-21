#pragma once

#include <array>
#include <cstddef>
#include <filesystem>
#include <vector>

struct Vec3 {
    double x = 0, y = 0, z = 0;
    Vec3 operator+(Vec3 b) const { return {x + b.x, y + b.y, z + b.z}; }
    Vec3 operator-(Vec3 b) const { return {x - b.x, y - b.y, z - b.z}; }
    Vec3 operator*(double k) const { return {x * k, y * k, z * k}; }
    Vec3 operator/(double k) const { return {x / k, y / k, z / k}; }
};

double dot(Vec3 a, Vec3 b);
Vec3 cross(Vec3 a, Vec3 b);
Vec3 unit(Vec3 v);

struct DepthMap {
    std::size_t height, width;
    std::vector<double> depth;
    std::size_t valid = 0;
    double maxDepth = 0;
};

using Face = std::array<std::size_t, 3>;
struct Mesh {
    std::vector<Vec3> points, normals;
    std::vector<Face> faces;
};

enum class MeshFormat { Stl, Obj, Ply };

DepthMap loadDepthMap(const std::filesystem::path &path);
Mesh triangulate(const DepthMap &map);
void exportMesh(const std::filesystem::path &path, MeshFormat format,
                const Mesh &mesh);
