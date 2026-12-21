import axios from 'axios';

const TOKEN_KEY = 'motorledger_session_token';

export const apiClient = axios.create({
  baseURL: 'http://127.0.0.1:4545',
  timeout: 15_000,
});

export function setAuthToken(token: string | null) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export function getAuthToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export async function initApiBaseUrl() {
  if (window.motorledgerElectron) {
    const url = await window.motorledgerElectron.getApiBaseUrl();
    apiClient.defaults.baseURL = url;
  }
}

apiClient.interceptors.request.use((config) => {
  const token = getAuthToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});
