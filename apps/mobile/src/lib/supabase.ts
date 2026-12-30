import './crypto-polyfill-install';
import { createClient } from '@supabase/supabase-js';
import { createAgentApi, createApi, createBookApi, createGameQuestionsApi, createMediaApi, createPlaceApi, createPlanAssistApi, createPostReaderApi, type Database } from '@bubble/shared';

import { readConfig } from './config';
import { secureStorage } from './secure-storage';

const { supabaseUrl, supabaseKey } = readConfig();

export const supabase = createClient<Database>(supabaseUrl, supabaseKey, {
  auth: {
    storage: secureStorage,
    flowType: 'pkce',
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

export const api = createApi(supabase);
export const media = createMediaApi(supabase);
export const places = createPlaceApi(supabase);
export const books = createBookApi(supabase);
export const agent = createAgentApi(supabase);
export const gameQuestions = createGameQuestionsApi(supabase);
export const planAssist = createPlanAssistApi(supabase);
export const postReader = createPostReaderApi(supabase);
