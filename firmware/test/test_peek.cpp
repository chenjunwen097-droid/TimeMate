/*
 * 守夜窥视包络的主机测试（不需要 ESP32 / PlatformIO）。
 *
 * 编译运行（Windows Git Bash）：
 *   g++ -std=c++17 -I../.. test_peek.cpp -o test_peek.exe && ./test_peek.exe
 *
 * 为什么单测这一层：
 *   "轻触窥视 4 秒后淡出回黑" 是端到端很难肉眼判定的时序（4s 谁数得准），
 *   但包络函数本身是纯函数，在主机上可以逐毫秒确定性地验证：
 *   常亮段不衰减、淡出段单调、到点归零、边界不跳变。
 */

#include <cstdio>
#include <cmath>

#include "firmware/features/presence_light/peek_curve.h"

static int gFails = 0;
#define CHECK(cond)                                                   \
  do {                                                                \
    if (!(cond)) {                                                    \
      printf("  FAIL %s:%d  %s\n", __FILE__, __LINE__, #cond);        \
      gFails++;                                                       \
    }                                                                 \
  } while (0)

static const uint32_t HOLD = 4000;
static const uint32_t FADE = 1200;

static void testHoldSegment() {
  printf("[peek] 常量段：4 秒内满亮，不衰减、不呼吸\n");
  CHECK(doll::peekGain(0, HOLD, FADE) == 1.0f);
  CHECK(doll::peekGain(1000, HOLD, FADE) == 1.0f);
  CHECK(doll::peekGain(3999, HOLD, FADE) == 1.0f);
}

static void testFadeSegment() {
  printf("[peek] 淡出段：单调下降，不反弹\n");
  float a = doll::peekGain(4000, HOLD, FADE);
  float b = doll::peekGain(4600, HOLD, FADE);
  float c = doll::peekGain(5199, HOLD, FADE);
  CHECK(a == 1.0f);
  CHECK(b > 0.0f && b < a);
  CHECK(c >= 0.0f && c < b);
}

static void testExpiry() {
  printf("[peek] 到期：5.2 秒后归零，落回守夜全黑\n");
  CHECK(doll::peekGain(HOLD + FADE, HOLD, FADE) == 0.0f);
  CHECK(doll::peekGain(HOLD + FADE + 1, HOLD, FADE) == 0.0f);
  CHECK(doll::peekGain(60000, HOLD, FADE) == 0.0f);
}

static void testZeroFadeNeverDividesByZero() {
  printf("[peek] 边界：fade=0 不除零，常量段后立刻归零\n");
  CHECK(doll::peekGain(0, HOLD, 0) == 1.0f);
  CHECK(doll::peekGain(HOLD, HOLD, 0) == 0.0f);
}

int main() {
  printf("=== presence_light 守夜窥视包络测试 ===\n");
  testHoldSegment();
  testFadeSegment();
  testExpiry();
  testZeroFadeNeverDividesByZero();
  if (gFails == 0) {
    printf("ALL PASS\n");
    return 0;
  }
  printf("%d FAILED\n", gFails);
  return 1;
}
