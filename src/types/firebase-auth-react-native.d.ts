// Firebase's "firebase/auth" types always point at the web build, which
// doesn't include getReactNativePersistence. Metro loads the React Native
// build on iOS/Android, where it does exist, so declare it here.
import type { Persistence } from "firebase/auth";

declare module "firebase/auth" {
  export function getReactNativePersistence(storage: {
    setItem(key: string, value: string): Promise<void>;
    getItem(key: string): Promise<string | null>;
    removeItem(key: string): Promise<void>;
  }): Persistence;
}
