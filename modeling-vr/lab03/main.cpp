#define SDL_MAIN_HANDLED
#include <SDL.h>
#include <SDL_opengl.h>

#include <algorithm>
#include <array>
#include <bit>
#include <cmath>
#include <cstdint>
#include <filesystem>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <limits>
#include <locale>
#include <stdexcept>
#include <string>
#include <string_view>
#include <vector>

namespace fs = std::filesystem;
using Vec = std::array<double, 3>;
using Face = std::array<std::size_t, 3>;

struct Map {
    std::size_t height, width;
    std::vector<double> depth;
    std::size_t valid = 0;
    double minDepth = std::numeric_limits<double>::infinity();
    double maxDepth = 0;
};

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

Map readMap(const fs::path &path) {
    std::ifstream in(path, std::ios::binary);
    if (!in) throw std::runtime_error("Cannot open input DAT");
    const auto bytes = fs::file_size(path);
    if (bytes < 16 || bytes % 8) throw std::runtime_error("Invalid DAT size");
    const auto count = (bytes - 16) / 8;
    const auto dimension = [count](double d) -> std::size_t {
        if (!std::isfinite(d) || d < 1 || d >= double(SIZE_MAX) ||
            d > static_cast<double>(count) || d != std::trunc(d))
            throw std::runtime_error("Invalid DAT dimension");
        return static_cast<std::size_t>(d);
    };
    Map map{dimension(readDouble(in)), dimension(readDouble(in)), {}};
    if (count % map.width || map.height != count / map.width)
        throw std::runtime_error("DAT dimensions do not match payload size");
    map.depth.resize(static_cast<std::size_t>(count));
    for (double &d : map.depth) {
        d = readDouble(in);
        if (!std::isfinite(d) || d < 0)
            throw std::runtime_error("Depth must be finite and nonnegative");
        if (d == 0) continue;
        ++map.valid;
        map.minDepth = std::min(map.minDepth, d);
        map.maxDepth = std::max(map.maxDepth, d);
    }
    if (!map.valid)
        throw std::runtime_error("DAT contains no surface samples");
    return map;
}

std::vector<Face> triangulate(const Map &map) {
    std::vector<Face> faces;
    for (std::size_t r = 1; r < map.height; ++r) {
        for (std::size_t c = 1; c < map.width; ++c) {
            const auto br = r * map.width + c;
            const auto bl = br - 1, tr = br - map.width, tl = tr - 1;
            const std::array ring{tl, bl, br, tr};
            Face partial{};
            int valid = 0;
            for (auto index : ring) {
                if (map.depth[index] == 0) continue;
                if (valid < 3) partial[valid] = index;
                ++valid;
            }
            if (valid == 3) faces.push_back(partial);
            if (valid != 4) continue;
            const double a = std::abs(map.depth[tl] - map.depth[br]);
            const double b = std::abs(map.depth[bl] - map.depth[tr]);
            if (a <= b) {
                faces.push_back({tl, bl, br});
                faces.push_back({tl, br, tr});
            } else {
                faces.push_back({tl, bl, tr});
                faces.push_back({bl, br, tr});
            }
        }
    }
    if (faces.empty()) throw std::runtime_error("No valid triangles");
    return faces;
}

Vec point(const Map &map, std::size_t index) {
    return {double(index % map.width),
            double(map.height - 1 - index / map.width),
            map.maxDepth - map.depth[index]};
}

Vec normal(const Vec &a, const Vec &b, const Vec &c) {
    const Vec u{b[0]-a[0], b[1]-a[1], b[2]-a[2]};
    const Vec v{c[0]-a[0], c[1]-a[1], c[2]-a[2]};
    const Vec n{u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2],
                u[0]*v[1]-u[1]*v[0]};
    const double length = std::hypot(n[0], n[1], n[2]);
    return {n[0]/length, n[1]/length, n[2]/length};
}

void saveStl(const fs::path &path, const Map &map,
             const std::vector<Face> &faces) {
    std::ofstream out(path);
    if (!out) throw std::runtime_error("Cannot open output STL");
    out.imbue(std::locale::classic());
    out << std::setprecision(12) << "solid depth_map\n";
    for (const auto &f : faces) {
        const std::array p{point(map, f[0]), point(map, f[1]),
                           point(map, f[2])};
        const auto n = normal(p[0], p[1], p[2]);
        out << "  facet normal " << n[0] << ' ' << n[1] << ' ' << n[2]
            << "\n    outer loop\n";
        for (const auto &v : p) {
            out << "      vertex " << v[0] << ' ' << v[1] << ' ' << v[2]
                << '\n';
        }
        out << "    endloop\n  endfacet\n";
    }
    out << "endsolid depth_map\n";
    out.close();
    if (!out) throw std::runtime_error("Failed to finish STL export");
}

struct Vertex {
    GLfloat x, y, z, r, g, b;
};

std::vector<Vertex> buildVertices(const Map &map,
                                  const std::vector<Face> &faces) {
    if (faces.size() > std::size_t(std::numeric_limits<GLsizei>::max()) / 3)
        throw std::runtime_error("Too many OpenGL vertices");
    std::vector<Vec> normals(map.depth.size());
    for (const auto &f : faces) {
        const auto n = normal(point(map, f[0]), point(map, f[1]),
                              point(map, f[2]));
        for (auto i : f)
            for (int j = 0; j < 3; ++j) normals[i][j] += n[j];
    }
    const auto extent = std::max({double(map.width), double(map.height),
                                  map.maxDepth - map.minDepth});
    const auto height = map.maxDepth - map.minDepth;
    std::vector<Vertex> vertices;
    vertices.reserve(faces.size() * 3);
    for (const auto &f : faces) {
        for (auto i : f) {
            const auto p = point(map, i);
            const auto n = normals[i];
            const double strength = std::hypot(n[0], n[1], n[2]);
            const double light = (-.36*n[0] + .42*n[1] + .83*n[2]) / strength;
            const double t = height > 0 ? p[2] / height : 0;
            const double shade = .48 + .52 * std::clamp(light, 0., 1.);
            vertices.push_back({
                GLfloat((p[0] - (map.width-1)/2.) / extent),
                GLfloat((p[1] - (map.height-1)/2.) / extent),
                GLfloat((p[2] - height/2.) / extent),
                GLfloat((.24 + .43*t)*shade), GLfloat((.58 + .28*t)*shade),
                GLfloat((.69 + .17*t)*shade)});
        }
    }
    return vertices;
}

struct View {
    double pitch = 49, yaw = -19, zoom = 1;
    bool wire = false;
};

void draw(const std::vector<Vertex> &mesh, const View &view, int w, int h) {
    glViewport(0, 0, w, h);
    glClearColor(.055f, .083f, .112f, 1);
    glClear(GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT);
    glEnable(GL_DEPTH_TEST);
    const double scale = .54 / view.zoom;
    const double aspect = double(w) / h;
    const double x = scale * std::max(1., aspect);
    const double y = scale * std::max(1., 1/aspect);
    glMatrixMode(GL_PROJECTION);
    glLoadIdentity();
    glOrtho(-x, x, -y, y, -4, 4);
    glMatrixMode(GL_MODELVIEW);
    glLoadIdentity();
    glRotated(view.pitch, 1, 0, 0);
    glRotated(view.yaw, 0, 0, 1);
    glPolygonMode(GL_FRONT_AND_BACK, view.wire ? GL_LINE : GL_FILL);
    glEnableClientState(GL_VERTEX_ARRAY);
    glEnableClientState(GL_COLOR_ARRAY);
    glVertexPointer(3, GL_FLOAT, sizeof(Vertex), &mesh.front().x);
    glColorPointer(3, GL_FLOAT, sizeof(Vertex), &mesh.front().r);
    glDrawArrays(GL_TRIANGLES, 0, static_cast<GLsizei>(mesh.size()));
    glDisableClientState(GL_COLOR_ARRAY);
    glDisableClientState(GL_VERTEX_ARRAY);
}

void capture(const fs::path &path, int w, int h) {
    const std::size_t row = std::size_t(w) * 3;
    std::vector<char> pixels(row * h);
    glPixelStorei(GL_PACK_ALIGNMENT, 1);
    glReadBuffer(GL_BACK);
    glReadPixels(0, 0, w, h, GL_RGB, GL_UNSIGNED_BYTE, pixels.data());
    std::ofstream out(path, std::ios::binary);
    out << "P6\n" << w << ' ' << h << "\n255\n";
    for (int y = h; y-- > 0;) out.write(pixels.data() + row*y, row);
    out.close();
    if (!out) throw std::runtime_error("Failed to write viewport capture");
}

struct Window {
    SDL_Window *window = nullptr;
    SDL_GLContext context = nullptr;
    ~Window() {
        if (context) SDL_GL_DeleteContext(context);
        if (window) SDL_DestroyWindow(window);
        SDL_Quit();
    }
};

void preview(const std::vector<Vertex> &mesh, const std::string &prefix) {
    SDL_SetMainReady();
    if (SDL_Init(SDL_INIT_VIDEO) != 0)
        throw std::runtime_error(SDL_GetError());
    Window ui;
    SDL_GL_SetAttribute(SDL_GL_CONTEXT_MAJOR_VERSION, 2);
    SDL_GL_SetAttribute(SDL_GL_CONTEXT_MINOR_VERSION, 1);
    SDL_GL_SetAttribute(SDL_GL_DEPTH_SIZE, 24);
    SDL_GL_SetAttribute(SDL_GL_DOUBLEBUFFER, 1);
    const char *title = "DepthMap / OpenGL | Drag / Wheel / T / R / W";
    ui.window = SDL_CreateWindow(title,
        SDL_WINDOWPOS_CENTERED, SDL_WINDOWPOS_CENTERED, 1100, 760,
        SDL_WINDOW_OPENGL | SDL_WINDOW_RESIZABLE | SDL_WINDOW_ALLOW_HIGHDPI);
    if (!ui.window) throw std::runtime_error(SDL_GetError());
    ui.context = SDL_GL_CreateContext(ui.window);
    if (!ui.context) throw std::runtime_error(SDL_GetError());
    std::cout << "OpenGL: " << glGetString(GL_VERSION) << std::endl;
    int w, h;
    View view;
    if (!prefix.empty()) {
        SDL_GL_GetDrawableSize(ui.window, &w, &h);
        draw(mesh, View{0, 0, 1, false}, w, h);
        capture(prefix + "-top.ppm", w, h);
        draw(mesh, view, w, h);
        capture(prefix + "-orbit.ppm", w, h);
        return;
    }
    SDL_GL_SetSwapInterval(1);
    bool running = true;
    while (running) {
        SDL_Event e;
        while (SDL_PollEvent(&e)) {
            if (e.type == SDL_QUIT) running = false;
            if (e.type == SDL_KEYDOWN) {
                switch (e.key.keysym.sym) {
                case SDLK_ESCAPE: running = false; break;
                case SDLK_t: view = {0, 0, 1, view.wire}; break;
                case SDLK_r: view = {}; break;
                case SDLK_w: view.wire = !view.wire; break;
                }
            }
            if (e.type == SDL_MOUSEMOTION &&
                (e.motion.state & SDL_BUTTON_LMASK)) {
                view.yaw += .4 * e.motion.xrel;
                view.pitch = std::clamp(view.pitch + .4*e.motion.yrel,
                                        -85., 85.);
            }
            if (e.type == SDL_MOUSEWHEEL) {
                const bool flipped = e.wheel.direction == SDL_MOUSEWHEEL_FLIPPED;
                const int dir = flipped ? -1 : 1;
                const double factor = std::pow(1.13, dir*e.wheel.y);
                view.zoom = std::clamp(view.zoom * factor, .34, 30.);
            }
        }
        SDL_GL_GetDrawableSize(ui.window, &w, &h);
        if (w && h) draw(mesh, view, w, h);
        SDL_GL_SwapWindow(ui.window);
        SDL_Delay(8);
    }
}

int main(int argc, char **argv) {
    try {
        const std::string_view mode = argc > 3 ? argv[3] : "";
        if (!(argc == 3 || (argc == 4 && mode == "--no-view") ||
              (argc == 5 && mode == "--capture"))) {
            std::cerr << "Usage: depthmap input.dat output.stl\n"
                      << "       [--no-view | --capture prefix]\n";
            return 2;
        }
        if (fs::exists(argv[2]) && fs::equivalent(argv[1], argv[2]))
            throw std::runtime_error("Input and output must differ");
        const auto map = readMap(argv[1]);
        const auto faces = triangulate(map);
        saveStl(argv[2], map, faces);
        std::cout << "Width x height: " << map.width << " x " << map.height
                  << "\nValid samples: " << map.valid
                  << "\nDepth range: " << std::fixed << std::setprecision(6)
                  << map.minDepth << " ... " << map.maxDepth
                  << "\nSTL triangles: " << faces.size() << std::endl;
        if (mode != "--no-view")
            preview(buildVertices(map, faces), argc == 5 ? argv[4] : "");
    } catch (const std::exception &error) {
        std::cerr << "Error: " << error.what() << '\n';
        return 1;
    }
}
