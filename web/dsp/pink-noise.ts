/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * A test signal: looped stereo pink noise (Paul Kellet filter).
 *
 * Why a separate file: each test-tone source of test-generator.ts is one file in dsp/. Used by:
 * sources/test-generator.ts.
 */

/** Makes a 4-second stereo buffer of Paul Kellet pink noise. Why: `startPinkNoise` loops it. */
export function createPinkNoiseBuffer(audioContext: AudioContext): AudioBuffer {
  const bufferSize = audioContext.sampleRate * 4;
  const buffer = audioContext.createBuffer(2, bufferSize, audioContext.sampleRate);
  for (let channelIndex = 0; channelIndex < 2; channelIndex++) {
    const data = buffer.getChannelData(channelIndex);
    let poleState0 = 0, poleState1 = 0, poleState2 = 0, poleState3 = 0, poleState4 = 0, poleState5 = 0, poleState6 = 0;
    for (let sampleIndex = 0; sampleIndex < bufferSize; sampleIndex++) {
      const white = Math.random() * 2 - 1;
      poleState0 = 0.99886 * poleState0 + white * 0.0555179;
      poleState1 = 0.99332 * poleState1 + white * 0.0750759;
      poleState2 = 0.96900 * poleState2 + white * 0.1538520;
      poleState3 = 0.86650 * poleState3 + white * 0.3104856;
      poleState4 = 0.55000 * poleState4 + white * 0.5329522;
      poleState5 = -0.7616 * poleState5 - white * 0.0168980;
      data[sampleIndex] = (poleState0 + poleState1 + poleState2 + poleState3 + poleState4 + poleState5 + poleState6 + white * 0.5362) * 0.11;
      poleState6 = white * 0.115926;
    }
  }
  return buffer;
}

/** Starts looped pink noise into `destination` and gives the node. Why: the Test Generator's 'pink'. */
export function startPinkNoise(audioContext: AudioContext, destination: AudioNode): AudioBufferSourceNode {
  const noiseNode = audioContext.createBufferSource();
  noiseNode.buffer = createPinkNoiseBuffer(audioContext);
  noiseNode.loop = true;
  noiseNode.connect(destination);
  noiseNode.start();
  return noiseNode;
}
