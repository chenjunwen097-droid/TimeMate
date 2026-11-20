import * as ImagePicker from 'expo-image-picker';

import { pickMediaLibraryAssets } from '@/messages/attachments';

jest.mock('expo-document-picker', () => ({
  getDocumentAsync: jest.fn(),
}));

jest.mock('expo-file-system', () => ({
  File: class {
    size = 1;
  },
}));

jest.mock('expo-image-picker', () => ({
  requestMediaLibraryPermissionsAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
}));

describe('media library selection', () => {
  it('keeps the system picker selection order with at most nine mixed assets', async () => {
    jest
      .mocked(ImagePicker.requestMediaLibraryPermissionsAsync)
      .mockResolvedValue({ granted: true } as never);
    jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValue({
      canceled: false,
      assets: [
        {
          uri: 'file:///first.jpg',
          type: 'image',
          fileName: 'first.jpg',
          mimeType: 'image/jpeg',
          fileSize: 10,
          width: 100,
          height: 100,
        },
        {
          uri: 'file:///second.mp4',
          type: 'video',
          fileName: 'second.mp4',
          mimeType: 'video/mp4',
          fileSize: 20,
          duration: 8_000,
          width: 100,
          height: 100,
        },
      ],
    } as never);

    const assets = await pickMediaLibraryAssets();

    expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        mediaTypes: ['images', 'videos'],
        allowsMultipleSelection: true,
        orderedSelection: true,
        selectionLimit: 9,
      }),
    );
    expect(assets.map((asset) => asset.file_name)).toEqual([
      'first.jpg',
      'second.mp4',
    ]);
  });
});
