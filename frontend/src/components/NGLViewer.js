import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as NGL from 'ngl';

const NGLViewer = ({ 
  pdbContent, 
  representation = 'cartoon', 
  trajectoryFrames = null,
  currentFrame = 0,
  onStageReady 
}) => {
  const containerRef = useRef(null);
  const stageRef = useRef(null);
  const structureRef = useRef(null);
  const trajectoryRef = useRef(null);
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    if (!containerRef.current) return;

    const stage = new NGL.Stage('ngl-stage', {
      backgroundColor: '#1a1a1a',
      cameraType: 'perspective'
    });
    stageRef.current = stage;

    const handleResize = () => {
      stage.handleResize();
    };
    window.addEventListener('resize', handleResize);

    if (onStageReady) {
      onStageReady(stage);
    }

    return () => {
      window.removeEventListener('resize', handleResize);
      stage.dispose();
    };
  }, [onStageReady]);

  useEffect(() => {
    if (!stageRef.current || !pdbContent) return;

    const stage = stageRef.current;

    if (structureRef.current) {
      stage.removeComponent(structureRef.current);
      structureRef.current = null;
      trajectoryRef.current = null;
    }

    const blob = new Blob([pdbContent], { type: 'text/plain' });
    stage.loadFile(blob, { ext: 'pdb' }).then((component) => {
      structureRef.current = component;
      updateRepresentation(component, representation);
      component.autoView();
      setIsLoaded(true);
    });
  }, [pdbContent]);

  useEffect(() => {
    if (structureRef.current) {
      structureRef.current.removeAllRepresentations();
      updateRepresentation(structureRef.current, representation);
    }
  }, [representation]);

  useEffect(() => {
    if (!trajectoryFrames || !structureRef.current) return;
    if (!trajectoryFrames.coordinates || trajectoryFrames.coordinates.length === 0) return;

    const structure = structureRef.current.structure;
    const coords = trajectoryFrames.coordinates;
    
    const traj = new NGL.Trajectory('trajectory', {
      frames: coords.length,
      atoms: structure.getAtomData('atomname').array,
      coordinates: new Float32Array(coords.flat(2))
    });
    
    if (trajectoryRef.current) {
      structure.removeTrajectory(trajectoryRef.current);
    }
    
    structure.addTrajectory(traj);
    trajectoryRef.current = traj;
    
    updateFrame(currentFrame);
  }, [trajectoryFrames]);

  const updateFrame = useCallback((frameIdx) => {
    if (!structureRef.current || !trajectoryRef.current) return;
    if (frameIdx < 0 || frameIdx >= trajectoryRef.current.frames) return;
    
    structureRef.current.setFrame(frameIdx);
  }, []);

  useEffect(() => {
    if (trajectoryRef.current) {
      updateFrame(currentFrame);
    }
  }, [currentFrame, updateFrame]);

  const updateRepresentation = (component, type) => {
    switch (type) {
      case 'cartoon':
        component.addRepresentation('cartoon', {
          colorScheme: 'residueIndex',
          aspectRatio: 5
        });
        break;
      case 'ball-and-stick':
        component.addRepresentation('ball+stick', {
          colorScheme: 'element',
          radiusScale: 0.5
        });
        break;
      case 'surface':
        component.addRepresentation('surface', {
          colorScheme: 'residueIndex',
          opacity: 0.8
        });
        component.addRepresentation('cartoon', {
          colorScheme: 'residueIndex'
        });
        break;
      case 'backbone':
        component.addRepresentation('backbone', {
          colorScheme: 'residueIndex',
          radiusScale: 1.0
        });
        break;
      case 'spacefill':
        component.addRepresentation('spacefill', {
          colorScheme: 'element',
          radiusScale: 0.8
        });
        break;
      case 'licorice':
        component.addRepresentation('licorice', {
          colorScheme: 'element',
          radiusScale: 0.2
        });
        break;
      default:
        component.addRepresentation('cartoon', {
          colorScheme: 'residueIndex'
        });
    }
  };

  const updateCoordinatesDirectly = useCallback((positions, frameIdx) => {
    if (!structureRef.current) return;
    
    const structure = structureRef.current.structure;
    const atomCount = structure.getAtomData('atomname').array.length;
    
    if (positions.length !== atomCount) {
      console.warn(`Atom count mismatch: expected ${atomCount}, got ${positions.length}`);
      return;
    }
    
    const positionArray = new Float32Array(positions.flat());
    structure.updateCoordinates(positionArray);
    structureRef.current.viewer.requestRender();
  }, []);

  return (
    <div className="viewer-container">
      <div id="ngl-stage" ref={containerRef} style={{ width: '100%', height: '100%' }} />
      {!isLoaded && pdbContent && (
        <div style={{
          position: 'absolute',
          top: '50%',
          left: '50%',
          transform: 'translate(-50%, -50%)',
          color: 'white',
          fontSize: '1.1rem'
        }}>
          Loading structure...
        </div>
      )}
      {!pdbContent && (
        <div style={{
          position: 'absolute',
          top: '50%',
          left: '50%',
          transform: 'translate(-50%, -50%)',
          color: '#7f8c8d',
          fontSize: '1rem',
          textAlign: 'center'
        }}>
          <div style={{ fontSize: '3rem', marginBottom: '10px' }}>🔬</div>
          <div>Select a protein to view its structure</div>
        </div>
      )}
    </div>
  );
};

export default NGLViewer;
