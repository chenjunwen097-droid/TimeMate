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

describe('MaMaiAvatar 带框留白', () => {
  type Node = {
    type?: string;
    props?: { style?: { width?: number; height?: number } };
    children?: Node[] | null;
  };
  function imageStyle(node: Node | null): { width?: number; height?: number } {
    if (!node) return {};
    if (node.type === 'Image') return node.props?.style ?? {};
    for (const child of node.children ?? []) {
      const found = imageStyle(child);
      if (found.width) return found;
    }
    return {};
  }

  it('带框头像在圆框内约 85% 缩放留白、不贴边超出', async () => {
    const screen = await render(<MaMaiAvatar size={52} />);
    const style = imageStyle(screen.toJSON() as Node | null);
    expect(style.width).toBe(Math.round(52 * 0.85));
    expect(style.height).toBe(Math.round(52 * 0.85));
  });

  it('frameless 头像保持满尺寸', async () => {
    const screen = await render(<MaMaiAvatar size={40} frameless />);
    const style = imageStyle(screen.toJSON() as Node | null);
    expect(style.width).toBe(40);
    expect(style.height).toBe(40);
  });
});
