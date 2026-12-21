#pragma once

#include "surface.hpp"

enum class Reflection { Lambert, Phong, CookTorrance };

struct Material {
    Reflection model;
    Vec3 albedo;
    double ambient, diffuse, specular, shininess, roughness, f0;
};

struct Light {
    Vec3 direction, color;
    double intensity;
};

struct Camera {
    Vec3 position, target, up;
    double height;
};

struct Config {
    std::filesystem::path input, mesh, bmp;
    MeshFormat format;
    int width, height;
    Vec3 background;
    Material material;
    Light light;
    Camera camera;
};

Config loadConfig(const std::filesystem::path &path);
