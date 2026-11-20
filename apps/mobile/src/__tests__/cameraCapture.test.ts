import {
  CAMERA_MAX_VIDEO_SECONDS,
  cameraMediaFromCapture,
} from '@/messages/cameraMedia';

describe('camera capture', () => {
  it('builds an image asset from the captured local file', () => {
    expect(
      cameraMediaFromCapture({
        kind: 'image',
        uri: 'file:///cache/photo.jpg',
        fileName: null,
        sizeBytes: 2048,
      }),
    ).toEqual({
      kind: 'image',
      uri: 'file:///cache/photo.jpg',
      content_type: 'image/jpeg',
      file_name: 'photo.jpg',
      size_bytes: 2048,
    });
  });

  it('builds a video asset and enforces a 20 second recording limit', () => {
    expect(CAMERA_MAX_VIDEO_SECONDS).toBe(20);
    expect(
      cameraMediaFromCapture({
        kind: 'video',
        uri: 'file:///cache/clip.mov',
        fileName: 'clip.mov',
        durationMs: 12_400,
        sizeBytes: 90_000,
      }),
    ).toEqual({
      kind: 'video',
      uri: 'file:///cache/clip.mov',
      content_type: 'video/quicktime',
      file_name: 'clip.mov',
      size_bytes: 90_000,
      duration_ms: 12_400,
    });
  });
});
