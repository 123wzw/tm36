#ifndef FES_CALCULATOR_H
#define FES_CALCULATOR_H

#include <vector>
#include <Eigen/Dense>

struct FESResult2D {
    Eigen::MatrixXd fes;
    std::vector<double> x_edges;
    std::vector<double> y_edges;
    double min_fes;
    double max_fes;
};

class FESCalculator {
public:
    FESCalculator(int n_bins = 50, double temperature = 300.0);
    
    FESResult2D compute_2d(const Eigen::MatrixXd& projections);
    
private:
    std::vector<double> create_edges(double min, double max, int n);
    
    int n_bins_;
    double temperature_;
    static constexpr double kB = 0.008314462618;
};

#endif
