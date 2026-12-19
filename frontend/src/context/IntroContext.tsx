import { createContext, useContext } from 'react';

export interface IntroContextValue {
  isIntroVisible: boolean;
  introCompleted: boolean;
  replayIntro: () => void;
}

export const IntroContext = createContext<IntroContextValue>({
  isIntroVisible: false,
  introCompleted: true,
  replayIntro: () => {},
});

export function useIntro() {
  return useContext(IntroContext);
}
