#include "fes_calculator.h"
#include <algorithm>
#include <cmath>
#include <limits>

FESCalculator::FESCalculator(int n_bins, double temperature)
    : n_bins_(n_bins), temperature_(temperature) {}

std::vector<double> FESCalculator::create_edges(double min, double max, int n) {
    std::vector<double> edges(n + 1);
    double step = (max - min) / n;
    for (int i = 0; i <= n; ++i) {
        edges[i] = min + i * step;
    }
    return edges;
}

FESResult2D FESCalculator::compute_2d(const Eigen::MatrixXd& projections) {
    if (projections.cols() < 2) {
        throw std::runtime_error("Need at least 2 dimensions for 2D FES");
    }
    
    int n_points = projections.rows();
    
    double x_min = projections.col(0).minCoeff();
    double x_max = projections.col(0).maxCoeff();
    double y_min = projections.col(1).minCoeff();
    double y_max = projections.col(1).maxCoeff();
    
    double x_padding = (x_max - x_min) * 0.05;
    double y_padding = (y_max - y_min) * 0.05;
    x_min -= x_padding;
    x_max += x_padding;
    y_min -= y_padding;
    y_max += y_padding;
    
    std::vector<double> x_edges = create_edges(x_min, x_max, n_bins_);
    std::vector<double> y_edges = create_edges(y_min, y_max, n_bins_);
    
    Eigen::MatrixXd histogram = Eigen::MatrixXd::Zero(n_bins_, n_bins_);
    
    for (int i = 0; i < n_points; ++i) {
        double x = projections(i, 0);
        double y = projections(i, 1);
        
        int x_bin = static_cast<int>((x - x_min) / (x_max - x_min) * n_bins_);
        int y_bin = static_cast<int>((y - y_min) / (y_max - y_min) * n_bins_);
        
        x_bin = std::max(0, std::min(n_bins_ - 1, x_bin));
        y_bin = std::max(0, std::min(n_bins_ - 1, y_bin));
        
        histogram(x_bin, y_bin) += 1.0;
    }
    
    double total_count = histogram.sum();
    double max_count = histogram.maxCoeff();
    
    Eigen::MatrixXd probability = histogram / total_count;
    
    double kBT = kB * temperature_;
    
    FESResult2D result;
    result.fes = Eigen::MatrixXd::Zero(n_bins_, n_bins_);
    result.min_fes = std::numeric_limits<double>::max();
    result.max_fes = -std::numeric_limits<double>::max();
    
    for (int i = 0; i < n_bins_; ++i) {
        for (int j = 0; j < n_bins_; ++j) {
            if (histogram(i, j) > 0) {
                result.fes(i, j) = -kBT * std::log(probability(i, j));
            } else {
                result.fes(i, j) = std::numeric_limits<double>::infinity();
            }
            
            if (result.fes(i, j) < result.min_fes && std::isfinite(result.fes(i, j))) {
                result.min_fes = result.fes(i, j);
            }
            if (result.fes(i, j) > result.max_fes && std::isfinite(result.fes(i, j))) {
                result.max_fes = result.fes(i, j);
            }
        }
    }
    
    double min_fes = result.min_fes;
    for (int i = 0; i < n_bins_; ++i) {
        for (int j = 0; j < n_bins_; ++j) {
            if (std::isfinite(result.fes(i, j))) {
                result.fes(i, j) -= min_fes;
            } else {
                result.fes(i, j) = result.max_fes - min_fes;
            }
        }
    }
    
    result.min_fes = 0;
    result.max_fes -= min_fes;
    result.x_edges = x_edges;
    result.y_edges = y_edges;
    
    return result;
}
