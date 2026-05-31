#include "pca_analysis.h"
#include <stdexcept>

PCAAnalysis::PCAAnalysis(int n_components) : n_components_(n_components) {}

void PCAAnalysis::center_data(Eigen::MatrixXd& data) {
    Eigen::VectorXd mean = data.colwise().mean();
    data.rowwise() -= mean.transpose();
}

PCAResult PCAAnalysis::fit_transform(const std::vector<std::vector<Coord3D>>& trajectory) {
    int n_frames = static_cast<int>(trajectory.size());
    if (n_frames == 0) {
        throw std::runtime_error("Empty trajectory");
    }
    
    int n_atoms = static_cast<int>(trajectory[0].size());
    int n_features = n_atoms * 3;
    
    Eigen::MatrixXd data(n_frames, n_features);
    
    for (int frame = 0; frame < n_frames; ++frame) {
        for (int atom = 0; atom < n_atoms; ++atom) {
            data(frame, atom * 3) = trajectory[frame][atom].x;
            data(frame, atom * 3 + 1) = trajectory[frame][atom].y;
            data(frame, atom * 3 + 2) = trajectory[frame][atom].z;
        }
    }
    
    center_data(data);
    
    Eigen::MatrixXd covariance = (data.transpose() * data) / (n_frames - 1.0);
    
    Eigen::SelfAdjointEigenSolver<Eigen::MatrixXd> solver(covariance);
    Eigen::VectorXd eigenvalues = solver.eigenvalues().reverse();
    Eigen::MatrixXd eigenvectors = solver.eigenvectors().rowwise().reverse();
    
    PCAResult result;
    
    int actual_components = std::min(n_components_, static_cast<int>(eigenvalues.size()));
    result.eigenvalues = eigenvalues.head(actual_components);
    result.eigenvectors = eigenvectors.leftCols(actual_components);
    
    result.projections = data * result.eigenvectors;
    
    double total_variance = eigenvalues.sum();
    result.variance_ratio = result.eigenvalues / total_variance;
    
    return result;
}
