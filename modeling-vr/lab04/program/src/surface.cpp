#include "surface.hpp"

#include <algorithm>
#include <bit>
#include <cmath>
#include <cstdint>
#include <fstream>
#include <iomanip>
#include <limits>
#include <locale>
#include <stdexcept>

double dot(Vec3 a, Vec3 b) {
    return a.x * b.x + a.y * b.y + a.z * b.z;
}

Vec3 cross(Vec3 a, Vec3 b) {
    return {a.y*b.z - a.z*b.y, a.z*b.x - a.x*b.z, a.x*b.y - a.y*b.x};
}

Vec3 unit(Vec3 v) {
    const double length = std::hypot(v.x, v.y, v.z);
    return length > 0 ? v / length : Vec3{};
}

namespace {

double readDouble(std::istream &in) {
    std::uint64_t bits = 0;
    for (unsigned shift = 0; shift < 64; shift += 8) {
        const int byte = in.get();
        if (byte == std::char_traits<char>::eof())
            throw std::runtime_error("Truncated DAT");
        bits |= std::uint64_t(byte) << shift;
    }
    static_assert(sizeof(double) == 8 &&
                  std::numeric_limits<double>::is_iec559);
    return std::bit_cast<double>(bits);
}

std::size_t dimension(double d, std::uintmax_t count) {
    if (!std::isfinite(d) || d < 1 || d != std::trunc(d) ||
        d > double(count) || d > std::numeric_limits<int>::max())
        throw std::runtime_error("Invalid DAT dimension");
    return static_cast<std::size_t>(d);
}

std::ostream &xyz(std::ostream &out, Vec3 v) {
    return out << v.x << ' ' << v.y << ' ' << v.z;
}

void writeStl(std::ostream &out, const Mesh &mesh) {
    out << "solid depth_map\n";
    for (const auto &f : mesh.faces) {
        const auto a = mesh.points[f[0]];
        const auto b = mesh.points[f[1]];
        const auto c = mesh.points[f[2]];
        xyz(out << "  facet normal ", unit(cross(b-a, c-a)));
        out << "\n    outer loop\n";
        for (auto i : f) xyz(out << "      vertex ", mesh.points[i]) << '\n';
        out << "    endloop\n  endfacet\n";
    }
    out << "endsolid depth_map\n";
}

void writeObj(std::ostream &out, const Mesh &mesh) {
    out << "o DepthMap\n";
    for (auto v : mesh.points) xyz(out << "v ", v) << '\n';
    for (auto n : mesh.normals) xyz(out << "vn ", n) << '\n';
    for (const auto &f : mesh.faces) {
        out << 'f';
        for (auto i : f) out << ' ' << i+1 << "//" << i+1;
        out << '\n';
    }
}

void writePly(std::ostream &out, const Mesh &mesh) {
    if (mesh.points.size() > std::size_t(std::numeric_limits<int>::max()))
        throw std::runtime_error("Too many vertices for signed PLY indices");
    out << "ply\nformat ascii 1.0\n"
        << "element vertex " << mesh.points.size() << '\n'
        << "property double x\nproperty double y\nproperty double z\n"
        << "element face " << mesh.faces.size() << '\n'
        << "property list uchar int vertex_indices\nend_header\n";
    for (auto v : mesh.points) xyz(out, v) << '\n';
    for (const auto &f : mesh.faces)
        out << "3 " << f[0] << ' ' << f[1] << ' ' << f[2] << '\n';
}

} // namespace

DepthMap loadDepthMap(const std::filesystem::path &path) {
    std::ifstream in(path, std::ios::binary);
    if (!in) throw std::runtime_error("Cannot open DAT: " + path.string());
    const auto bytes = std::filesystem::file_size(path);
    if (bytes < 16 || bytes % 8) throw std::runtime_error("Invalid DAT size");
    const auto count = (bytes - 16) / 8;
    DepthMap map{dimension(readDouble(in), count),
                 dimension(readDouble(in), count), {}};
    if (count % map.width || map.height != count / map.width ||
        count > map.depth.max_size())
        throw std::runtime_error("DAT dimensions do not match payload size");
    map.depth.resize(static_cast<std::size_t>(count));
    for (double &d : map.depth) {
        d = readDouble(in);
        if (!std::isfinite(d) || d < 0)
            throw std::runtime_error("Depth must be finite and nonnegative");
        if (d == 0) continue;
        ++map.valid;
        map.maxDepth = std::max(map.maxDepth, d);
    }
    return map;
}

Mesh triangulate(const DepthMap &map) {
    Mesh mesh;
    constexpr auto missing = std::numeric_limits<std::size_t>::max();
    std::vector<std::size_t> index(map.depth.size(), missing);
    const auto add = [&](Face f) {
        for (auto &id : f) {
            if (index[id] == missing) {
                index[id] = mesh.points.size();
                mesh.points.push_back({double(id % map.width),
                    double(map.height - 1 - id / map.width),
                    map.maxDepth - map.depth[id]});
            }
            id = index[id];
        }
        mesh.faces.push_back(f);
    };
    for (std::size_t r = 1; r < map.height; ++r) {
        for (std::size_t c = 1; c < map.width; ++c) {
            const auto br = r * map.width + c, bl = br - 1;
            const auto tr = br - map.width, tl = tr - 1;
            const std::size_t ring[]{tl, bl, br, tr};
            Face partial{};
            int valid = 0;
            for (auto id : ring) {
                if (map.depth[id] == 0) continue;
                if (valid < 3) partial[valid] = id;
                ++valid;
            }
            if (valid == 3) add(partial);
            if (valid != 4) continue;
            const double a = std::abs(map.depth[tl] - map.depth[br]);
            const double b = std::abs(map.depth[bl] - map.depth[tr]);
            if (a <= b) {
                add({tl, bl, br});
                add({tl, br, tr});
            } else {
                add({tl, bl, tr});
                add({bl, br, tr});
            }
        }
    }
    if (mesh.faces.empty()) throw std::runtime_error("No valid triangles");
    mesh.normals.resize(mesh.points.size());
    for (const auto &f : mesh.faces) {
        const auto a = mesh.points[f[0]], b = mesh.points[f[1]];
        const auto n = cross(b-a, mesh.points[f[2]]-a);
        for (auto i : f) mesh.normals[i] = mesh.normals[i] + n;
    }
    for (auto &n : mesh.normals) n = unit(n);
    return mesh;
}

void exportMesh(const std::filesystem::path &path, MeshFormat format,
                const Mesh &mesh) {
    std::ofstream out(path);
    if (!out) throw std::runtime_error("Cannot write mesh: " + path.string());
    out.imbue(std::locale::classic());
    out << std::setprecision(12);
    switch (format) {
        case MeshFormat::Stl: writeStl(out, mesh); break;
        case MeshFormat::Obj: writeObj(out, mesh); break;
        case MeshFormat::Ply: writePly(out, mesh); break;
    }
    out.close();
    if (!out) throw std::runtime_error("Failed to finish mesh export");
}
