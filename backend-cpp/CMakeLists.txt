cmake_minimum_required(VERSION 3.14)
project(ProteinAnalysisCpp)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

include(FetchContent)

FetchContent_Declare(
    crow
    GIT_REPOSITORY https://github.com/CrowCpp/Crow.git
    GIT_TAG v1.0+5
)
FetchContent_MakeAvailable(crow)

FetchContent_Declare(
    eigen
    GIT_REPOSITORY https://gitlab.com/libeigen/eigen.git
    GIT_TAG 3.4.0
)
FetchContent_MakeAvailable(eigen)

add_executable(protein_analysis_service
    src/main.cpp
    src/pdb_parser.cpp
    src/xtc_parser.cpp
    src/contact_map.cpp
    src/pca_analysis.cpp
    src/fes_calculator.cpp
    src/utils.cpp
)

find_package(OpenMP)
if(OpenMP_CXX_FOUND)
    target_link_libraries(protein_analysis_service
        PRIVATE
        Crow::Crow
        Eigen3::Eigen
        OpenMP::OpenMP_CXX
    )
    target_compile_options(protein_analysis_service PRIVATE -O3 -march=native)
else()
    target_link_libraries(protein_analysis_service
        PRIVATE
        Crow::Crow
        Eigen3::Eigen
    )
    target_compile_options(protein_analysis_service PRIVATE -O3 -march=native)
endif()

target_include_directories(protein_analysis_service
    PRIVATE
    ${CMAKE_CURRENT_SOURCE_DIR}/src
)
