/**
 * Redux Store Configuration
 * Manages application state for Smashanger Mobile
 */

import { configureStore } from '@reduxjs/toolkit';
import { 
  persistStore, 
  persistReducer,
  FLUSH,
  REHYDRATE,
  PAUSE,
  PERSIST,
  PURGE,
  REGISTER,
} from 'redux-persist';
import EncryptedStorage from 'react-native-encrypted-storage';

// Reducers
import authReducer from './authSlice';
import chatReducer from './chatSlice';
import contactsReducer from './contactsSlice';
import hardwareReducer from './hardwareSlice';
import settingsReducer from './settingsSlice';

// Persist configuration
const persistConfig = {
  key: 'smashanger',
  storage: EncryptedStorage,
  whitelist: ['auth', 'contacts', 'settings'], // Only persist these slices
  blacklist: ['chat', 'hardware'], // Don't persist temporary data
};

// Chat persist config (separate for security)
const chatPersistConfig = {
  key: 'chat',
  storage: EncryptedStorage,
  whitelist: ['conversations'], // Only persist conversation metadata
  blacklist: ['messages', 'temporaryMessages'], // Don't persist message content
};

// Settings persist config
const settingsPersistConfig = {
  key: 'settings',
  storage: EncryptedStorage,
  whitelist: ['securityMode', 'notifications', 'theme', 'language'],
};

const rootReducer = {
  auth: persistReducer(persistConfig, authReducer),
  chat: persistReducer(chatPersistConfig, chatReducer),
  contacts: persistReducer(persistConfig, contactsReducer),
  hardware: hardwareReducer, // Don't persist hardware state
  settings: persistReducer(settingsPersistConfig, settingsReducer),
};

export const store = configureStore({
  reducer: rootReducer,
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware({
      serializableCheck: {
        ignoredActions: [FLUSH, REHYDRATE, PAUSE, PERSIST, PURGE, REGISTER],
        // Ignore these field paths in all actions
        ignoredActionsPaths: ['meta.arg', 'payload.timestamp'],
        // Ignore these paths in the state
        ignoredPaths: ['hardware.device', 'chat.wsConnection'],
      },
    }),
  devTools: __DEV__,
});

export const persistor = persistStore(store);

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;

// Typed hooks
import { useDispatch, useSelector, TypedUseSelectorHook } from 'react-redux';
export const useAppDispatch = () => useDispatch<AppDispatch>();
export const useAppSelector: TypedUseSelectorHook<RootState> = useSelector;