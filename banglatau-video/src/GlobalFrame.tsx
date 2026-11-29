import React, {createContext, useContext} from 'react';

export const GlobalFrameContext = createContext(0);

export const useGlobalFrame = () => useContext(GlobalFrameContext);
