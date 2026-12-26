import { createContext, type ComponentRef, type RefObject } from 'react';
import { View } from 'react-native';

export type SurfaceBlurTarget = RefObject<ComponentRef<typeof View> | null>;

export const SurfaceBlurContext = createContext<SurfaceBlurTarget | null>(null);
