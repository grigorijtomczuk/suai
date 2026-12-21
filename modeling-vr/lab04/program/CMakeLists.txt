cmake_minimum_required(VERSION 3.18)
project(surface_render LANGUAGES CXX)

find_package(json-c CONFIG REQUIRED)

add_executable(surface_render
    src/main.cpp src/config.cpp src/surface.cpp src/render.cpp)
target_compile_features(surface_render PRIVATE cxx_std_20)
target_link_libraries(surface_render PRIVATE json-c::json-c)
