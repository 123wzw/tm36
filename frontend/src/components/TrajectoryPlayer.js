import React, { useState, useEffect, useCallback } from 'react';

const TrajectoryPlayer = ({ 
  numFrames, 
  currentFrame, 
  onFrameChange, 
  keyframes = [],
  onAddKeyframe,
  isPlaying,
  setIsPlaying
}) => {
  const [playbackSpeed, setPlaybackSpeed] = useState(1);

  useEffect(() => {
    let interval = null;
    if (isPlaying && numFrames > 0) {
      interval = setInterval(() => {
        onFrameChange((prev) => {
          if (prev >= numFrames - 1) {
            setIsPlaying(false);
            return 0;
          }
          return prev + playbackSpeed;
        });
      }, 100);
    }
    return () => clearInterval(interval);
  }, [isPlaying, numFrames, playbackSpeed, onFrameChange, setIsPlaying]);

  const handleSliderChange = (e) => {
    const frame = parseInt(e.target.value, 10);
    onFrameChange(frame);
  };

  const handleAddKeyframe = () => {
    if (onAddKeyframe) {
      onAddKeyframe(currentFrame);
    }
  };

  return (
    <div className="timeline-controls">
      <button
        className="btn btn-primary"
        onClick={() => setIsPlaying(!isPlaying)}
      >
        {isPlaying ? '⏸ Pause' : '▶ Play'}
      </button>
      
      <button
        className="btn btn-secondary"
        onClick={() => onFrameChange(0)}
      >
        ⏮ First
      </button>
      
      <button
        className="btn btn-secondary"
        onClick={() => onFrameChange(Math.max(0, currentFrame - 1))}
      >
        ◀ Prev
      </button>
      
      <input
        type="range"
        min="0"
        max={numFrames - 1}
        value={currentFrame}
        onChange={handleSliderChange}
        style={{ position: 'relative' }}
      />
      
      <button
        className="btn btn-secondary"
        onClick={() => onFrameChange(Math.min(numFrames - 1, currentFrame + 1))}
      >
        Next ▶
      </button>
      
      <button
        className="btn btn-secondary"
        onClick={() => onFrameChange(numFrames - 1)}
      >
        Last ⏭
      </button>
      
      <div className="frame-display">
        Frame: {currentFrame} / {numFrames - 1}
      </div>
      
      <select
        value={playbackSpeed}
        onChange={(e) => setPlaybackSpeed(parseInt(e.target.value, 10))}
      >
        <option value="1">1x</option>
        <option value="2">2x</option>
        <option value="5">5x</option>
        <option value="10">10x</option>
      </select>
      
      <button
        className="btn btn-success"
        onClick={handleAddKeyframe}
      >
        ⭐ Add Keyframe
      </button>
      
      {keyframes.length > 0 && (
        <div style={{ display: 'flex', gap: '5px', alignItems: 'center' }}>
          <span style={{ color: '#7f8c8d', fontSize: '0.85rem' }}>
            Keyframes: {keyframes.length}
          </span>
        </div>
      )}
    </div>
  );
};

export default TrajectoryPlayer;
