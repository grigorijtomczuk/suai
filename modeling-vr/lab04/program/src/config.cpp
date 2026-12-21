#include "config.hpp"

#include <json-c/json.h>

#include <cmath>
#include <memory>
#include <stdexcept>
#include <string>

namespace fs = std::filesystem;

namespace {

using Json = json_object *;
using Document = std::unique_ptr<json_object, decltype(&json_object_put)>;

Json field(Json parent, const char *name) {
    Json value = nullptr;
    if (!json_object_object_get_ex(parent, name, &value) || !value)
        throw std::runtime_error(std::string("Missing JSON field: ") + name);
    return value;
}

std::string text(Json object, const char *name) {
    const auto value = field(object, name);
    if (!json_object_is_type(value, json_type_string) ||
        json_object_get_string_len(value) == 0)
        throw std::runtime_error(std::string("Expected string: ") + name);
    return {json_object_get_string(value),
            static_cast<std::size_t>(json_object_get_string_len(value))};
}

double number(Json value, const char *name, double lo, double hi) {
    if (!json_object_is_type(value, json_type_double) &&
        !json_object_is_type(value, json_type_int))
        throw std::runtime_error(std::string("Expected number: ") + name);
    const double n = json_object_get_double(value);
    if (!std::isfinite(n) || n < lo || n > hi)
        throw std::runtime_error(std::string("Number out of range: ") + name);
    return n;
}

double scalar(Json object, const char *name, double lo, double hi) {
    return number(field(object, name), name, lo, hi);
}

Vec3 vector(Json object, const char *name, double lo, double hi) {
    Json a = field(object, name);
    if (!json_object_is_type(a, json_type_array) ||
        json_object_array_length(a) != 3)
        throw std::runtime_error(std::string("Expected 3 components: ") + name);
    return {number(json_object_array_get_idx(a,0), name,lo,hi),
            number(json_object_array_get_idx(a,1), name,lo,hi),
            number(json_object_array_get_idx(a,2), name,lo,hi)};
}

int pixels(Json image, const char *name) {
    const auto v = field(image, name);
    if (!json_object_is_type(v, json_type_int))
        throw std::runtime_error(std::string("Expected pixel count: ") + name);
    return static_cast<int>(number(v, name, 1, 8192));
}

fs::path location(const fs::path &base, Json object, const char *name) {
    const auto value = text(object, name);
    if (value.find('\0') != std::string::npos)
        throw std::runtime_error(std::string("Invalid path: ") + name);
    return fs::weakly_canonical(base / fs::path(std::u8string(value.begin(), value.end())));
}

MeshFormat meshFormat(const std::string &name) {
    if (name == "stl") return MeshFormat::Stl;
    if (name == "obj") return MeshFormat::Obj;
    if (name == "ply") return MeshFormat::Ply;
    throw std::runtime_error("output.format must be stl, obj or ply");
}

Reflection reflection(const std::string &name) {
    if (name == "lambert") return Reflection::Lambert;
    if (name == "phong") return Reflection::Phong;
    if (name == "cook_torrance") return Reflection::CookTorrance;
    throw std::runtime_error("Unknown reflection_model.name");
}

bool sameFile(const fs::path &a, const fs::path &b) {
    return a == b || (fs::exists(a) && fs::exists(b) && fs::equivalent(a,b));
}

} // namespace

Config loadConfig(const fs::path &path) {
    const Document doc(json_object_from_file(path.string().c_str()),
                       json_object_put);
    if (!doc || !json_object_is_type(doc.get(), json_type_object))
        throw std::runtime_error("Cannot read JSON config: " + path.string());
    const auto base = fs::absolute(path).parent_path();
    const auto input = field(doc.get(), "input");
    const auto output = field(doc.get(), "output");
    const auto image = field(doc.get(), "image");
    const auto material = field(doc.get(), "reflection_model");
    const auto light = field(doc.get(), "light");
    const auto camera = field(doc.get(), "camera");
    const auto format = text(output, "format");

    Config c{};
    c.input = location(base, input, "file_name");
    c.mesh = location(base, output, "file_name");
    c.bmp = location(base, image, "file_name");
    c.format = meshFormat(format);
    if (c.mesh.extension() != "." + format || c.bmp.extension() != ".bmp")
        throw std::runtime_error("Output extensions do not match formats");
    const auto configPath = fs::weakly_canonical(path);
    if (sameFile(c.input,c.mesh) || sameFile(c.input,c.bmp) ||
        sameFile(c.mesh,c.bmp) || sameFile(configPath,c.mesh) ||
        sameFile(configPath,c.bmp))
        throw std::runtime_error("Input, config and output files must differ");

    c.width = pixels(image, "width");
    c.height = pixels(image, "height");
    c.background = vector(image, "background", 0, 1);
    c.material = {reflection(text(material, "name")),
        vector(material, "albedo",0,1), scalar(material,"ambient",0,1),
        scalar(material,"diffuse",0,1), scalar(material,"specular",0,1),
        scalar(material,"shininess",1,1024), scalar(material,"roughness",.04,1),
        scalar(material,"f0",0,1)};
    c.light = {unit(vector(light,"direction",-1e9,1e9)),
               vector(light,"color",0,1), scalar(light,"intensity",0,50)};
    c.camera = {vector(camera,"position",-1e9,1e9),
                vector(camera,"target",-1e9,1e9),
                unit(vector(camera,"up",-1e9,1e9)),
                scalar(camera,"orthographic_height",1e-4,1e10)};

    const auto view = unit(c.camera.target-c.camera.position);
    const auto right = cross(view, c.camera.up);
    if (dot(c.light.direction,c.light.direction) == 0 || dot(right,right) < 1e-12)
        throw std::runtime_error("Invalid light direction or camera axes");
    return c;
}
