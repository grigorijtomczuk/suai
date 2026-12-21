#include "render.hpp"

#include <algorithm>
#include <cmath>
#include <fstream>
#include <limits>
#include <numbers>
#include <stdexcept>

namespace {

struct Projected {
    double x, y, depth;
};

double edge(Projected a, Projected b, double x, double y) {
    return (b.x-a.x)*(y-a.y) - (b.y-a.y)*(x-a.x);
}

std::uint8_t srgb(double linear) {
    const double x = std::clamp(linear, 0., 1.);
    const double y = x <= .0031308 ? 12.92*x
                                 : 1.055*std::pow(x, 1./2.4)-.055;
    return static_cast<std::uint8_t>(std::lround(255*y));
}

Pixel pixel(Vec3 color) { return {srgb(color.x), srgb(color.y), srgb(color.z)}; }

Vec3 shade(Vec3 n, Vec3 view, const Material &m, const Light &light) {
    n = unit(n);
    const auto ambient = m.albedo * m.ambient;
    const auto l = light.direction;
    const double nl = std::max(0., dot(n,l)), nv = std::max(0., dot(n,view));
    if (nl <= 0 || nv <= 0) return ambient;

    constexpr double pi = std::numbers::pi_v<double>;
    auto direct = m.albedo * (m.diffuse * nl / pi);
    if (m.model == Reflection::Phong) {
        const auto reflected = n*(2*nl)-l;
        const double s = m.specular *
            std::pow(std::max(0.,dot(reflected,view)), m.shininess);
        direct = direct + Vec3{s,s,s};
    }
    if (m.model == Reflection::CookTorrance) {
        const auto half = unit(l + view);
        const double nh = std::clamp(dot(n,half),0.,1.);
        const double vh = std::clamp(dot(view,half),0.,1.);
        if (nh > 1e-6 && vh > 1e-6) {
            const double cos2 = nh*nh, a2 = m.roughness*m.roughness;
            const double d = std::exp(-(1-cos2)/(a2*cos2)) / (pi*a2*cos2*cos2);
            const double g = std::min({1., 2*nh*nv/vh, 2*nh*nl/vh});
            const double f = m.f0 + (1-m.f0)*std::pow(1-vh,5);
            // The incident cosine cancels the nl factor in the BRDF.
            const double s = m.specular*d*g*f / (4*nv);
            direct = direct*(1-f) + Vec3{s,s,s};
        }
    }
    return ambient + Vec3{direct.x*light.color.x, direct.y*light.color.y,
                         direct.z*light.color.z} * light.intensity;
}

void little(std::ostream &out, std::uint32_t value, unsigned bytes) {
    for (unsigned i = 0; i < bytes; ++i) {
        out.put(static_cast<char>(value & 255));
        value >>= 8;
    }
}

} // namespace

Image render(const Mesh &mesh, const Config &c) {
    Image image{c.width,c.height,{}};
    const auto size = std::size_t(c.width) * c.height;
    image.pixels.assign(size, pixel(c.background));
    const auto far = std::numeric_limits<double>::infinity();
    std::vector<double> zbuffer(size, far);

    const auto forward = unit(c.camera.target-c.camera.position);
    const auto right = unit(cross(forward,c.camera.up));
    const auto up = cross(right,forward);
    const double scale = c.height/c.camera.height;
    std::vector<Projected> screen;
    screen.reserve(mesh.points.size());
    for (const auto p : mesh.points) {
        const auto q = p-c.camera.target;
        screen.push_back({c.width/2. + scale*dot(q,right),
                          c.height/2. - scale*dot(q,up),
                          dot(p-c.camera.position,forward)});
    }

    for (const auto &f : mesh.faces) {
        const auto a = screen[f[0]], b = screen[f[1]], d = screen[f[2]];
        const double area = edge(a,b,d.x,d.y);
        if (!std::isfinite(area) || std::abs(area) < 1e-10) continue;
        const double loX = std::max(0.,std::min({a.x,b.x,d.x})-.5);
        const double hiX = std::min(c.width-1.,std::max({a.x,b.x,d.x})-.5);
        const double loY = std::max(0.,std::min({a.y,b.y,d.y})-.5);
        const double hiY = std::min(c.height-1.,std::max({a.y,b.y,d.y})-.5);
        if (loX > hiX || loY > hiY) continue;
        for (int y = int(std::ceil(loY)); y <= int(hiY); ++y) {
            for (int x = int(std::ceil(loX)); x <= int(hiX); ++x) {
                const double wa = edge(b,d,x+.5,y+.5)/area;
                const double wb = edge(d,a,x+.5,y+.5)/area;
                const double wd = 1-wa-wb;
                if (std::min({wa,wb,wd}) < -1e-10) continue;
                const double z = wa*a.depth + wb*b.depth + wd*d.depth;
                const auto i = std::size_t(y)*c.width + x;
                if (z <= 0 || z >= zbuffer[i]) continue;
                if (zbuffer[i] == far) ++image.covered;
                zbuffer[i] = z;
                const auto n = mesh.normals[f[0]]*wa + mesh.normals[f[1]]*wb +
                               mesh.normals[f[2]]*wd;
                image.pixels[i] = pixel(shade(n,forward*-1,c.material,c.light));
            }
        }
    }
    return image;
}

void writeBmp(const std::filesystem::path &path, const Image &image) {
    std::ofstream out(path, std::ios::binary);
    if (!out) throw std::runtime_error("Cannot write BMP: " + path.string());
    const auto stride = (std::uint32_t(image.width)*3 + 3) & ~3u;
    const auto bytes = stride * std::uint32_t(image.height);
    out.write("BM",2);
    little(out,54+bytes,4);
    little(out,0,4);
    little(out,54,4);
    little(out,40,4);
    little(out,image.width,4);
    little(out,image.height,4);
    little(out,1,2);
    little(out,24,2);
    little(out,0,4);
    little(out,bytes,4);
    for (int i = 0; i < 4; ++i) little(out,0,4);

    std::vector<char> row(stride,0);
    for (int y = image.height; y-- > 0;) {
        for (int x = 0; x < image.width; ++x) {
            const auto &rgb = image.pixels[std::size_t(y)*image.width+x];
            row[3*x]   = static_cast<char>(rgb[2]);
            row[3*x+1] = static_cast<char>(rgb[1]);
            row[3*x+2] = static_cast<char>(rgb[0]);
        }
        out.write(row.data(), row.size());
    }
    out.close();
    if (!out) throw std::runtime_error("Failed to finish BMP export");
}
