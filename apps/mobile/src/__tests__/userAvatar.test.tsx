import { render } from '@testing-library/react-native';

import { MaMaiAvatar, UserAvatar } from '@/components/UserAvatar';

describe('UserAvatar and MaMaiAvatar accessibility labels', () => {
  it('places 麦麦黄色玩偶头像 only on MaMaiAvatar and not on UserAvatar', async () => {
    const userScreen = await render(<UserAvatar avatarKey="lavender" />);
    expect(userScreen.queryByLabelText('麦麦黄色玩偶头像')).toBeNull();

    const mamaiScreen = await render(<MaMaiAvatar />);
    expect(mamaiScreen.getByLabelText('麦麦黄色玩偶头像')).toBeTruthy();
  });
});
