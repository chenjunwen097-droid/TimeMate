import { render } from '@testing-library/react-native';

import { MaMaiAvatar, UserAvatar } from '@/components/UserAvatar';
import { preserveStableSignedUrl, stripSignedUrlQuery } from '@/utils/stableSignedUrl';

describe('UserAvatar and MaMaiAvatar', () => {
  it('places 麦麦黄色玩偶头像 only on MaMaiAvatar and not on UserAvatar', async () => {
    const userScreen = await render(<UserAvatar avatarKey="lavender" />);
    expect(userScreen.queryByLabelText('麦麦黄色玩偶头像')).toBeNull();

    const mamaiScreen = await render(<MaMaiAvatar />);
    expect(mamaiScreen.getByLabelText('麦麦黄色玩偶头像')).toBeTruthy();
  });

  it('keeps existing avatar URI when only presigned MinIO query tokens rotate, avoiding 15s flicker', async () => {
    const firstUrl =
      'https://cdn.example/avatars/partner.jpg?X-Amz-Date=20261123T100000Z&X-Amz-Signature=abc';
    const rotatedQueryUrl =
      'https://cdn.example/avatars/partner.jpg?X-Amz-Date=20261123T100015Z&X-Amz-Signature=def';
    const updatedObjectUrl =
      'https://cdn.example/avatars/partner-new.jpg?X-Amz-Date=20261123T100030Z&X-Amz-Signature=ghi';

    expect(stripSignedUrlQuery(firstUrl)).toBe(
      'https://cdn.example/avatars/partner.jpg',
    );
    expect(preserveStableSignedUrl(firstUrl, rotatedQueryUrl)).toBe(firstUrl);
    expect(preserveStableSignedUrl(firstUrl, updatedObjectUrl)).toBe(
      updatedObjectUrl,
    );

    const screen = await render(
      <UserAvatar avatarKey="sky" avatarUrl={firstUrl} />,
    );
    expect(screen.getByLabelText('自定义头像').props.source).toEqual({
      uri: firstUrl,
    });

    await screen.rerender(
      <UserAvatar avatarKey="sky" avatarUrl={rotatedQueryUrl} />,
    );
    expect(screen.getByLabelText('自定义头像').props.source).toEqual({
      uri: firstUrl,
    });

    await screen.rerender(
      <UserAvatar avatarKey="sky" avatarUrl={updatedObjectUrl} />,
    );
    expect(screen.getByLabelText('自定义头像').props.source).toEqual({
      uri: updatedObjectUrl,
    });
  });
});
