#pragma once

#include "config.hpp"

#include <cstdint>

using Pixel = std::array<std::uint8_t, 3>;
struct Image {
    int width, height;
    std::vector<Pixel> pixels;
    std::size_t covered = 0;
};

Image render(const Mesh &mesh, const Config &config);
void writeBmp(const std::filesystem::path &path, const Image &image);
