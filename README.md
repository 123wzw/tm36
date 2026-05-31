# 蛋白质结构和折叠过程可视化分析平台

一个完整的蛋白质分子动力学模拟分析平台，提供3D可视化、轨迹分析和自由能计算功能。

## 项目架构

```
tm36/
├── frontend/              # React 前端
│   ├── src/
│   │   ├── components/    # UI组件 (NGLViewer, TrajectoryPlayer, AnalysisCharts)
│   │   └── pages/         # 页面组件 (Dashboard, Proteins, Trajectories, Analysis)
│   └── package.json
├── backend-python/        # Python后端 (FastAPI + MDAnalysis)
│   ├── app/
│   │   ├── analysis/      # 蛋白质分析模块 (RMSD, RMSF, DSSP)
│   │   ├── api/           # API路由
│   │   ├── models.py      # 数据库模型
│   │   ├── database.py    # 数据库连接
│   │   ├── storage.py     # MinIO存储
│   │   └── config.py      # 配置
│   ├── main.py
│   └── requirements.txt
├── backend-cpp/           # C++后端服务
│   ├── src/
│   │   ├── main.cpp       # Crow HTTP服务器
│   │   ├── contact_map.cpp
│   │   ├── pca_analysis.cpp
│   │   ├── fes_calculator.cpp
│   │   ├── pdb_parser.cpp
│   │   └── xtc_parser.cpp
│   └── CMakeLists.txt
└── docker/                # Docker配置
    ├── docker-compose.yml
    ├── Dockerfile.python
    ├── Dockerfile.cpp
    └── Dockerfile.frontend
```

## 功能特性

### 🔬 3D结构可视化
- **多种表示方式**: Cartoon, Ball & Stick, Surface, Backbone, Spacefill, Licorice
- **NGL Viewer**: 高性能WebGL分子渲染
- **交互控制**: 旋转、缩放、平移

### 📊 分子动力学分析

**Python后端 (MDAnalysis)**:
- **RMSD (均方根偏差)**: 衡量结构稳定性
- **RMSF (均方根涨落)**: 残基柔性分析
- **DSSP (二级结构)**: 螺旋、折叠、无规则卷曲变化
- **Rg (回转半径)**: 蛋白质紧凑度

**C++后端 (高性能计算)**:
- **接触图 (Contact Map)**: 残基间相互作用
- **PCA (主成分分析)**: 降维可视化
- **FES (自由能面)**: 折叠路径分析

### 📂 数据管理
- **PostgreSQL**: 蛋白质元数据、轨迹信息、关键帧标注
- **MinIO**: 大规模轨迹文件对象存储

### ✨ 高级功能
- **轨迹切片下载**: 导出感兴趣的帧范围
- **关键帧标注**: 标记折叠过程中的重要状态
- **轨迹播放**: 动态查看折叠过程
- **速度控制**: 1x, 2x, 5x, 10x 播放速度

## 快速开始

### 使用 Docker (推荐)

```bash
cd docker
docker-compose up -d
```

服务地址:
- 前端: http://localhost:3000
- Python API: http://localhost:8000
- C++ API: http://localhost:8080
- MinIO控制台: http://localhost:9001
- PostgreSQL: localhost:5432

### 手动启动

#### 1. 启动数据库和存储
```bash
cd docker
docker-compose up -d postgres minio
```

#### 2. Python后端
```bash
cd backend-python
pip install -r requirements.txt
python main.py
```

#### 3. C++后端
```bash
cd backend-cpp
mkdir build && cd build
cmake ..
make -j4
./protein_analysis_service
```

#### 4. 前端
```bash
cd frontend
npm install
npm start
```

## API文档

### Python后端 API

#### 蛋白质管理
- `GET /api/proteins` - 获取蛋白质列表
- `POST /api/proteins` - 上传蛋白质PDB文件
- `GET /api/proteins/{id}` - 获取蛋白质详情
- `GET /api/proteins/{id}/pdb` - 获取PDB文件内容

#### 轨迹管理
- `GET /api/trajectories` - 获取轨迹列表
- `POST /api/trajectories` - 上传轨迹 (PDB+XTC)
- `GET /api/trajectories/{id}` - 获取轨迹详情
- `GET /api/trajectories/{id}/slice` - 下载轨迹切片
- `POST /api/trajectories/{id}/keyframes` - 添加关键帧标注

#### 分析接口
- `GET /api/analysis/rmsd/{trajectory_id}` - 计算RMSD
- `GET /api/analysis/rmsf/{trajectory_id}` - 计算RMSF
- `GET /api/analysis/dssp/{trajectory_id}` - 计算二级结构
- `GET /api/analysis/rg/{trajectory_id}` - 计算回转半径
- `GET /api/analysis/contact-map/{trajectory_id}` - 接触图 (C++)
- `GET /api/analysis/pca/{trajectory_id}` - PCA分析 (C++)
- `GET /api/analysis/fes/{trajectory_id}` - 自由能面 (C++)

### C++后端 API

- `POST /contact-map` - 计算接触图
- `POST /pca` - PCA降维
- `POST /fes` - 自由能面计算

## 技术栈

### 前端
- React 18
- NGL Viewer (WebGL分子可视化)
- Recharts (图表)
- React Router

### Python后端
- FastAPI
- MDAnalysis (分子动力学分析)
- SQLAlchemy + PostgreSQL
- MinIO SDK

### C++后端
- Crow (HTTP框架)
- Eigen (线性代数)
- 原生XTC/PDB解析器

## 使用示例

1. 访问 http://localhost:3000
2. 在 "Proteins" 页面上传PDB文件
3. 在 "Trajectories" 页面上传XTC轨迹文件
4. 点击 "Analyze" 进入分析页面
5. 选择不同的分析类型查看结果
6. 添加关键帧标注重要构象

## 支持的文件格式

- **拓扑文件**: PDB
- **轨迹文件**: GROMACS XTC
