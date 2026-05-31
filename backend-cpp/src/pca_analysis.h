#ifndef PCA_ANALYSIS_H
#define PCA_ANALYSIS_H

#include <vector>
#include <Eigen/Dense>
#include "utils.h"

struct PCAResult {
    Eigen::MatrixXd projections;
    Eigen::VectorXd eigenvalues;
    Eigen::VectorXd variance_ratio;
    Eigen::MatrixXd eigenvectors;
};

class PCAAnalysis {
public:
    explicit PCAAnalysis(int n_components = 2);
    
    PCAResult fit_transform(const std::vector<std::vector<Coord3D>>& trajectory);
    
private:
    void center_data(Eigen::MatrixXd& data);
    
    int n_components_;
};

#endif
