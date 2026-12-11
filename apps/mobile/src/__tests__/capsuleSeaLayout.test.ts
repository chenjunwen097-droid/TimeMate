import {
  capsuleAssetSizeFor,
  capsuleFloatParams,
  hashCapsuleId,
  layoutCapsuleLayer,
  layoutCapsuleSceneLayer,
  SEA_SAFE_BOUNDS,
  seaLayerHeights,
} from '@/components/emotion/capsuleSeaLayout';

describe('layoutCapsuleLayer (id 哈希确定性布局)', () => {
  it('同 id 布局稳定、渲染间不跳位', () => {
    const ids = ['a-1', 'b-2', 'c-3', 'd-4'];
    expect(layoutCapsuleLayer(ids)).toEqual(layoutCapsuleLayer([...ids]));
    expect(hashCapsuleId('a-1')).toBe(hashCapsuleId('a-1'));
    expect(hashCapsuleId('a-1')).not.toBe(hashCapsuleId('a-2'));
  });

  it('层内不越界：x/y 均在 (0,1) 内且留边', () => {
    const ids = Array.from({ length: 12 }, (_, i) => `cap-${i}`);
    for (const spot of layoutCapsuleLayer(ids)) {
      expect(spot.x).toBeGreaterThan(0.04);
      expect(spot.x).toBeLessThan(0.96);
      expect(spot.y).toBeGreaterThan(0.08);
      expect(spot.y).toBeLessThan(0.92);
      expect(spot.phase).toBeGreaterThanOrEqual(0);
      expect(spot.phase).toBeLessThan(1);
    }
  });

  it('相位错开：同层胶囊不齐步', () => {
    const ids = Array.from({ length: 8 }, (_, i) => `phase-${i}`);
    const phases = layoutCapsuleLayer(ids).map((s) => s.phase);
    expect(new Set(phases.map((p) => p.toFixed(3))).size).toBeGreaterThanOrEqual(7);
  });

  it('空层返回空数组，单枚居中附近', () => {
    expect(layoutCapsuleLayer([])).toEqual([]);
    const [only] = layoutCapsuleLayer(['only-one']);
    expect(only.x).toBeGreaterThan(0.3);
    expect(only.x).toBeLessThan(0.7);
  });
});

describe('seaLayerHeights (矮屏压缩)', () => {
  it('三层之和等于海景总高', () => {
    const h = seaLayerHeights(560);
    expect(h.surface + h.shallows + h.seabed).toBeCloseTo(560, 5);
    expect(h.surface).toBeGreaterThan(0);
    expect(h.shallows).toBeGreaterThan(0);
    expect(h.seabed).toBeGreaterThan(0);
  });

  it('总高变小层高按比例压缩，不溢出', () => {
    const tall = seaLayerHeights(560);
    const short = seaLayerHeights(320);
    expect(short.surface).toBeLessThan(tall.surface);
    expect(short.shallows).toBeLessThan(tall.shallows);
    expect(short.seabed).toBeLessThan(tall.seabed);
    expect(short.surface + short.shallows + short.seabed).toBeCloseTo(320, 5);
  });
});

describe('capsuleFloatParams (浮动倾斜与降级)', () => {
  it('海面明显 > 浅滩慢 > 海底静止', () => {
    const surface = capsuleFloatParams('surface', 3);
    const shallows = capsuleFloatParams('shallows', 3);
    const seabed = capsuleFloatParams('seabed', 3);
    expect(surface.amplitudePx).toBeGreaterThan(shallows.amplitudePx);
    expect(surface.tiltDeg).toBeGreaterThan(shallows.tiltDeg);
    expect(surface.periodMs).toBeLessThan(shallows.periodMs);
    expect(seabed.amplitudePx).toBe(0);
    expect(seabed.tiltDeg).toBe(0);
    expect(seabed.enabled).toBe(false);
  });

  it('总数 >20 关浅滩浮动，海面保留', () => {
    expect(capsuleFloatParams('shallows', 21).enabled).toBe(false);
    expect(capsuleFloatParams('shallows', 20).enabled).toBe(true);
    expect(capsuleFloatParams('surface', 30).enabled).toBe(true);
  });
});

describe('capsuleAssetSizeFor (时长编码 × 层缩放)', () => {
  it('层缩放 1 / 0.85 / 0.7', () => {
    const surface = capsuleAssetSizeFor(30, 'surface');
    expect(capsuleAssetSizeFor(30, 'shallows')).toBeCloseTo(surface * 0.85, 0);
    expect(capsuleAssetSizeFor(30, 'seabed')).toBeCloseTo(surface * 0.7, 0);
  });

  it('时长越长胶囊越大', () => {
    expect(capsuleAssetSizeFor(10, 'surface')).toBeLessThan(
      capsuleAssetSizeFor(30, 'surface'),
    );
    expect(capsuleAssetSizeFor(30, 'surface')).toBeLessThan(
      capsuleAssetSizeFor(50, 'surface'),
    );
  });
});

describe('layoutCapsuleSceneLayer (百分比安全区锚定，防飘出水面线)', () => {
  it('海面 y 锁定波光带、浅滩/海底各在安全带内', () => {
    for (const layer of ['surface', 'shallows', 'seabed'] as const) {
      const ids = Array.from({ length: 12 }, (_, i) => `${layer}-${i}`);
      for (const spot of layoutCapsuleSceneLayer(layer, ids)) {
        expect(spot.y).toBeGreaterThanOrEqual(SEA_SAFE_BOUNDS[layer].yMin);
        expect(spot.y).toBeLessThanOrEqual(SEA_SAFE_BOUNDS[layer].yMax);
        expect(spot.x).toBeGreaterThan(0.04);
        expect(spot.x).toBeLessThan(0.96);
      }
    }
    // 海面带在水面线附近且不进标题区、海底带不压底部封存钮
    expect(SEA_SAFE_BOUNDS.surface.yMin).toBeGreaterThanOrEqual(0.26);
    expect(SEA_SAFE_BOUNDS.surface.yMax).toBeLessThanOrEqual(0.44);
    expect(SEA_SAFE_BOUNDS.seabed.yMax).toBeLessThanOrEqual(0.88);
  });
});
