#include "render.hpp"

#include <iostream>

int main(int argc, char **argv) {
    if (argc > 2) {
        std::cerr << "Usage: surface_render [config.json]\n";
        return 2;
    }
    try {
        const auto configPath = argc == 2 ? argv[1] : "config/lambert.json";
        const auto config = loadConfig(configPath);
        const auto map = loadDepthMap(config.input);
        const auto mesh = triangulate(map);
        const auto image = render(mesh, config);
        if (!image.covered)
            throw std::runtime_error("The surface is outside the camera view");

        std::filesystem::create_directories(config.mesh.parent_path());
        std::filesystem::create_directories(config.bmp.parent_path());
        exportMesh(config.mesh, config.format, mesh);
        writeBmp(config.bmp, image);
        std::cout << "Map: " << map.width << " x " << map.height
                  << ", valid samples: " << map.valid
                  << "\nMesh: " << mesh.points.size() << " vertices, "
                  << mesh.faces.size() << " triangles"
                  << "\nImage: " << image.width << " x " << image.height
                  << ", covered pixels: " << image.covered
                  << "\nMesh file: " << config.mesh.filename().string()
                  << "\nImage file: " << config.bmp.filename().string() << '\n';
    } catch (const std::exception &error) {
        std::cerr << "Error: " << error.what() << '\n';
        return 1;
    }
}
