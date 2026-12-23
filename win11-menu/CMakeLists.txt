cmake_minimum_required(VERSION 3.20)
project(AnyMDMenu LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
# Link the C++ runtime into the DLL, so users need no extra download.
set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")

add_library(AnyMDMenu SHARED src/AnyMDMenu.cpp src/AnyMDMenu.def)
target_compile_definitions(AnyMDMenu PRIVATE UNICODE _UNICODE WINVER=0x0A00 _WIN32_WINNT=0x0A00)
target_link_libraries(AnyMDMenu PRIVATE ole32 shell32 shlwapi)
if(MSVC)
  target_compile_options(AnyMDMenu PRIVATE /W4 /utf-8)
endif()
