import { useState, useEffect, useCallback, useRef } from 'react';
import axios from 'axios';

const WINDOW_SIZE = 50;
const CHUNK_SIZE = 100;
const MAX_CACHED_CHUNKS = 20;

const useTrajectoryCache = (trajectoryId, numFrames) => {
  const [frameCache, setFrameCache] = useState(new Map());
  const [isLoading, setIsLoading] = useState(false);
  const [loadingProgress, setLoadingProgress] = useState(0);
  const [playbackDirection, setPlaybackDirection] = useState(1);
  const lastFrameRef = useRef(0);
  const loadingChunksRef = useRef(new Set());
  const chunkAccessTimeRef = useRef(new Map());

  const chunkKey = (chunkId) => `chunk_${chunkId}`;

  const getChunkForFrame = useCallback((frame) => {
    return Math.floor(frame / CHUNK_SIZE);
  }, []);

  const getFrameRangeForChunk = useCallback((chunkId) => {
    const start = chunkId * CHUNK_SIZE;
    const end = Math.min(start + CHUNK_SIZE, numFrames);
    return { start, end };
  }, [numFrames]);

  const hexToFloat32Array = useCallback((hexString, shape) => {
    const bytes = new Uint8Array(hexString.match(/.{1,2}/g).map(byte => parseInt(byte, 16)));
    const floats = new Float32Array(bytes.buffer);
    return floats;
  }, []);

  const reshapeCoordinates = useCallback((flatArray, shape) => {
    const [nFrames, nAtoms, nCoords] = shape;
    const result = [];
    let idx = 0;
    for (let f = 0; f < nFrames; f++) {
      const frame = [];
      for (let a = 0; a < nAtoms; a++) {
        frame.push([
          flatArray[idx],
          flatArray[idx + 1],
          flatArray[idx + 2]
        ]);
        idx += 3;
      }
      result.push(frame);
    }
    return result;
  }, []);

  const loadChunk = useCallback(async (chunkId) => {
    if (chunkId < 0 || loadingChunksRef.current.has(chunkId)) return null;
    
    const { start, end } = getFrameRangeForChunk(chunkId);
    if (start >= numFrames) return null;

    loadingChunksRef.current.add(chunkId);
    setIsLoading(true);

    try {
      const response = await axios.get(`/api/trajectories/${trajectoryId}/frames`, {
        params: {
          start_frame: start,
          end_frame: end,
          step: 1,
          selection: 'backbone'
        }
      });

      const data = response.data;
      const flatCoords = hexToFloat32Array(data.coordinates_base64, data.shape);
      const coordinates = reshapeCoordinates(flatCoords, data.shape);

      chunkAccessTimeRef.current.set(chunkKey(chunkId), Date.now());

      const newFrameCache = new Map(frameCache);
      for (let i = 0; i < coordinates.length; i++) {
        const globalFrame = start + i;
        if (globalFrame < numFrames) {
          newFrameCache.set(globalFrame, {
            coordinates: coordinates[i],
            chunkId,
            loadedAt: Date.now()
          });
        }
      }
      setFrameCache(newFrameCache);

      setLoadingProgress((prev) => {
        const loadedChunks = Math.ceil(newFrameCache.size / CHUNK_SIZE);
        const totalChunks = Math.ceil(numFrames / CHUNK_SIZE);
        return Math.min(100, Math.round((loadedChunks / totalChunks) * 100));
      });

      cleanupOldChunks();

      return coordinates;
    } catch (error) {
      console.error(`Failed to load chunk ${chunkId}:`, error);
      return null;
    } finally {
      loadingChunksRef.current.delete(chunkId);
      if (loadingChunksRef.current.size === 0) {
        setIsLoading(false);
      }
    }
  }, [trajectoryId, numFrames, frameCache, getFrameRangeForChunk, hexToFloat32Array, reshapeCoordinates]);

  const cleanupOldChunks = useCallback(() => {
    const chunks = Array.from(chunkAccessTimeRef.current.entries());
    if (chunks.length <= MAX_CACHED_CHUNKS) return;

    chunks.sort((a, b) => a[1] - b[1]);
    const chunksToRemove = chunks.slice(0, chunks.length - MAX_CACHED_CHUNKS);

    const newFrameCache = new Map(frameCache);
    chunksToRemove.forEach(([chunkKeyStr]) => {
      const chunkId = parseInt(chunkKeyStr.replace('chunk_', ''), 10);
      const { start, end } = getFrameRangeForChunk(chunkId);
      
      for (let f = start; f < end; f++) {
        newFrameCache.delete(f);
      }
      chunkAccessTimeRef.current.delete(chunkKeyStr);
    });

    setFrameCache(newFrameCache);
  }, [frameCache, getFrameRangeForChunk]);

  const ensureWindow = useCallback(async (centerFrame) => {
    const direction = centerFrame > lastFrameRef.current ? 1 : centerFrame < lastFrameRef.current ? -1 : playbackDirection;
    setPlaybackDirection(direction);
    lastFrameRef.current = centerFrame;

    const windowStart = Math.max(0, centerFrame - WINDOW_SIZE);
    const windowEnd = Math.min(numFrames - 1, centerFrame + WINDOW_SIZE);

    const startChunk = getChunkForFrame(windowStart);
    const endChunk = getChunkForFrame(windowEnd);

    const neededChunks = [];
    for (let c = startChunk; c <= endChunk; c++) {
      if (!loadingChunksRef.current.has(c)) {
        let hasAllFrames = true;
        const { start, end } = getFrameRangeForChunk(c);
        for (let f = start; f < end; f++) {
          if (!frameCache.has(f)) {
            hasAllFrames = false;
            break;
          }
        }
        if (!hasAllFrames) {
          neededChunks.push(c);
        } else {
          chunkAccessTimeRef.current.set(chunkKey(c), Date.now());
        }
      }
    }

    if (direction > 0) {
      const lookAheadChunk = endChunk + 1;
      const maxChunk = getChunkForFrame(numFrames - 1);
      if (lookAheadChunk <= maxChunk && !loadingChunksRef.current.has(lookAheadChunk)) {
        neededChunks.push(lookAheadChunk);
      }
    } else if (direction < 0) {
      const lookBackChunk = startChunk - 1;
      if (lookBackChunk >= 0 && !loadingChunksRef.current.has(lookBackChunk)) {
        neededChunks.unshift(lookBackChunk);
      }
    }

    if (neededChunks.length > 0) {
      await Promise.all(neededChunks.map(chunkId => loadChunk(chunkId)));
    }
  }, [numFrames, frameCache, playbackDirection, getChunkForFrame, getFrameRangeForChunk, loadChunk]);

  const getFrameCoordinates = useCallback((frame) => {
    const cached = frameCache.get(frame);
    return cached ? cached.coordinates : null;
  }, [frameCache]);

  const getFramesForRange = useCallback((start, end) => {
    const coordinates = [];
    const missing = [];
    
    for (let f = start; f < end; f++) {
      const cached = frameCache.get(f);
      if (cached) {
        coordinates.push(cached.coordinates);
      } else {
        missing.push(f);
      }
    }
    
    return { coordinates, missing };
  }, [frameCache]);

  const isFrameCached = useCallback((frame) => {
    return frameCache.has(frame);
  }, [frameCache]);

  const getCachedWindowAround = useCallback((centerFrame) => {
    const coords = [];
    const frames = [];
    
    for (let f = centerFrame - WINDOW_SIZE; f <= centerFrame + WINDOW_SIZE; f++) {
      if (f >= 0 && f < numFrames && frameCache.has(f)) {
        coords.push(frameCache.get(f).coordinates);
        frames.push(f);
      }
    }
    
    return { frames, coordinates: coords };
  }, [frameCache, numFrames]);

  const clearCache = useCallback(() => {
    setFrameCache(new Map());
    loadingChunksRef.current.clear();
    chunkAccessTimeRef.current.clear();
    setLoadingProgress(0);
  }, []);

  return {
    frameCache,
    isLoading,
    loadingProgress,
    ensureWindow,
    getFrameCoordinates,
    getFramesForRange,
    isFrameCached,
    getCachedWindowAround,
    clearCache,
    cacheSize: frameCache.size,
    WINDOW_SIZE,
    CHUNK_SIZE
  };
};

export default useTrajectoryCache;
