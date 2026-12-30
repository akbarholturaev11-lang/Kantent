cmake_minimum_required(VERSION 3.16)
project(studio_timing LANGUAGES C CXX)
# Use exactly the same locked whisper.cpp tree and model as the CLI.
add_subdirectory("${WHISPER_SOURCE}" whisper EXCLUDE_FROM_ALL)
add_executable(align-take align-take.cpp)
target_compile_features(align-take PRIVATE cxx_std_17)
target_link_libraries(align-take PRIVATE whisper ggml)
