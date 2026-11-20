import type { AuthenticatedRequest } from '@/api/client';
import { prepareNativeLocalFile } from '@/media/nativeLocalFile';
import { uploadLocalMedia } from '@/media/uploadLocalMedia';

describe('Shared media upload', () => {
  it('prepares a protected content URI and uploads the cached file bytes natively', async () => {
    const request = jest.fn().mockResolvedValue({
      object_key: 'shared-media/couple/photo.jpg',
      upload_url: 'http://127.0.0.1:9000/photo.jpg',
      method: 'PUT',
      headers: { 'Content-Type': 'image/jpeg' },
    }) as unknown as AuthenticatedRequest;
    const preparedFile = {
      uri: 'file:///cache/timemate-photo.jpg',
      sizeBytes: 11,
      cleanup: jest.fn().mockResolvedValue(undefined),
    };
    const prepareNativeFile = jest.fn().mockResolvedValue(preparedFile);
    const uploadNativeFile = jest.fn().mockResolvedValue(undefined);
    const copyToCache = jest
      .fn()
      .mockResolvedValue('file:///cache/timemate-photo.jpg');

    const uploaded = await uploadLocalMedia(request, {
      kind: 'image',
      uri: 'content://com.android.providers.media.documents/document/image%3A42',
      contentType: 'image/jpeg',
      fileName: 'photo.jpg',
      sizeBytes: 11,
      platform: 'native',
      copyToCache,
      prepareNativeFile,
      uploadNativeFile,
    });

    expect(prepareNativeFile).toHaveBeenCalledWith({
      uri: 'content://com.android.providers.media.documents/document/image%3A42',
      contentType: 'image/jpeg',
      copyToCache,
    });
    expect(uploadNativeFile).toHaveBeenCalledWith({
      file: preparedFile,
      target: expect.objectContaining({
        object_key: 'shared-media/couple/photo.jpg',
      }),
      contentType: 'image/jpeg',
    });
    expect(preparedFile.cleanup).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith(
      '/api/v1/media/uploads',
      expect.objectContaining({
        body: JSON.stringify({
          kind: 'image',
          content_type: 'image/jpeg',
          size_bytes: 11,
          file_name: 'photo.jpg',
        }),
      }),
    );
    expect(uploaded.size_bytes).toBe(11);
  });

  it('copies protected media into cache and removes the temporary copy', async () => {
    const copyToCache = jest
      .fn()
      .mockResolvedValue('file:///cache/timemate-photo.jpg');
    const inspectFile = jest.fn().mockResolvedValue({
      exists: true,
      size: 4096,
    });
    const removeFile = jest.fn().mockResolvedValue(undefined);

    const file = await prepareNativeLocalFile({
      uri: 'content://media/external/images/42',
      contentType: 'image/png',
      copyToCache,
      inspectFile,
      removeFile,
    });

    expect(copyToCache).toHaveBeenCalledWith(
      'content://media/external/images/42',
      'image/png',
    );
    expect(file).toEqual(
      expect.objectContaining({
        uri: 'file:///cache/timemate-photo.jpg',
        sizeBytes: 4096,
      }),
    );

    await file.cleanup();
    expect(removeFile).toHaveBeenCalledWith('file:///cache/timemate-photo.jpg');
  });
});
