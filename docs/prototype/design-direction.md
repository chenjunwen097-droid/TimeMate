# TimeMate Mobile Prototype Design Direction

## Product Feeling

TimeMate should feel like a quiet shared space rather than a productivity dashboard. The interface borrows the soft lavender atmosphere and rounded forms of `ui参考图.png`, but uses fewer repeated cards, stronger typographic contrast, and one memorable environmental illustration per main flow.

## Visual Tokens

### Color

- Ink: `#26243A`
- Soft ink: `#66637E`
- Paper: `#FBFAFF`
- Signal lavender: `#6F74D8`
- Cloud lavender: `#ECEEFF`
- Warm peach: `#FFD1BF`
- Quiet mint: `#CBEBDD`

The primary hue is lavender, with peach used for warmth and mint reserved for confirmation and private-record notes.

### Type

Use the platform's rounded or humanist sans-serif rather than an editorial serif. Chinese copy carries the interface, so hierarchy comes from size, weight, and spacing rather than decorative type treatments.

- Display: 27–30px, weight 700
- Title: 21–22px, weight 700
- Subtitle: 16px, weight 600
- Body: 14–15px, line height 22–23px
- Supporting copy: 10–12px, line height 16–18px

### Layout

- Design at a 390px phone width and allow expansion to 430px.
- Use 20px page padding, 12px grid gaps, and 44px minimum touch targets.
- Keep the floating bottom navigation at 72px high with a 28px radius.
- Use large atmospheric panels for Home, Status Card preview, Private Vent, Story Game, and Relationship Sandbox; use open lists or trails elsewhere.

## Screen Rhythm

```text
Home
┌──────────────────────────┐
│ brand             notice │
│ ┌──────────────────────┐ │
│ │ greeting + CTA + pair│ │
│ └──────────────────────┘ │
│ partner status cards     │
│ quick entries            │
│ gentle prompt            │
│ floating navigation      │
└──────────────────────────┘

Private Vent
┌──────────────────────────┐
│ back      private title  │
│ private invitation panel │
│ text / voice switch      │
│ private composer         │
│ analysis trail           │
│ editable draft           │
└──────────────────────────┘
```

## Principles

1. One atmospheric focal point per flow; surrounding UI remains quiet.
2. Privacy is expressed through spacing and language, not lock-icon decoration everywhere.
3. Shared partner content and private MaMai content use visibly different surroundings.
4. Status, feedback, and guidance remain lightweight conversational supports, never scores or tasks.
5. Error and empty states explain the next action in plain language.
