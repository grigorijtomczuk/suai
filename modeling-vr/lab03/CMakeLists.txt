cmake_minimum_required(VERSION 3.18)
project(depthmap LANGUAGES CXX)

find_package(SDL2 CONFIG REQUIRED)
find_package(OpenGL REQUIRED)

add_executable(depthmap main.cpp)
target_compile_features(depthmap PRIVATE cxx_std_20)
target_link_libraries(depthmap PRIVATE SDL2::SDL2 OpenGL::GL)
if(APPLE)
    target_compile_definitions(depthmap PRIVATE GL_SILENCE_DEPRECATION)
endif()
