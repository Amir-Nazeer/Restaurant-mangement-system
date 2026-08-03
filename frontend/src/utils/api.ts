const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api';

const getHeaders = () => {
  const headers: HeadersInit = {
    'Content-Type': 'application/json',
  };
  
  if (typeof window !== 'undefined') {
    const token = localStorage.getItem('ros_token');
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
  }
  return headers;
};

export const apiRequest = async (endpoint: string, options: RequestInit = {}) => {
  const url = `${API_BASE_URL}${endpoint}`;
  const headers = getHeaders();
  
  const config = {
    ...options,
    headers: {
      ...headers,
      ...options.headers,
    },
  };

  try {
    const response = await fetch(url, config);
    const data = await response.json();
    
    if (!response.ok) {
      throw new Error(data.message || 'Something went wrong');
    }
    
    return data;
  } catch (error: any) {
    throw new Error(error.message || 'Network error occurred');
  }
};

export const authAPI = {
  login: (credentials: any) => apiRequest('/auth/login', {
    method: 'POST',
    body: JSON.stringify(credentials),
  }),
  register: (userData: any) => apiRequest('/auth/register', {
    method: 'POST',
    body: JSON.stringify(userData),
  }),
  getMe: () => apiRequest('/auth/me', {
    method: 'GET',
  }),
};

export const restaurantAPI = {
  getBranches: () => apiRequest('/restaurant/branches'),
  getMyReservations: () => apiRequest('/restaurant/reservations/my'),
  getTables: (branchId: string) => apiRequest(`/restaurant/branches/${branchId}/tables`),
  getStats: (branchId: string) => apiRequest(`/restaurant/branches/${branchId}/stats`),
  getTodayReservations: (branchId: string) => apiRequest(`/restaurant/branches/${branchId}/reservations/today`),
  getAllReservations: (branchId: string, page = 1, status?: string) => {
    const params = new URLSearchParams({ page: String(page) });
    if (status) params.append('status', status);
    return apiRequest(`/restaurant/branches/${branchId}/reservations?${params}`);
  },
  updateTableStatus: (tableId: string, status: string) =>
    apiRequest(`/restaurant/tables/${tableId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  createReservation: (branchId: string, data: any) =>
    apiRequest(`/restaurant/branches/${branchId}/reservations`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  cancelReservation: (reservationId: string) =>
    apiRequest(`/restaurant/reservations/${reservationId}/cancel`, {
      method: 'PATCH',
    }),
  checkInReservation: (reservationId: string) =>
    apiRequest(`/restaurant/reservations/${reservationId}/check-in`, {
      method: 'POST',
    }),
  modifyReservation: (reservationId: string, data: any) =>
    apiRequest(`/restaurant/reservations/${reservationId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  walkIn: (branchId: string, data: any) =>
    apiRequest(`/restaurant/branches/${branchId}/walkin`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  getPredictiveAnalytics: (branchId: string) =>
    apiRequest(`/restaurant/branches/${branchId}/predictive-analytics`),
  downloadDailyReport: async (branchId: string) => {
    const token = typeof window !== 'undefined' ? localStorage.getItem('ros_token') : null;
    const url = `${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api'}/restaurant/branches/${branchId}/reports/daily`;
    
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    
    if (!response.ok) {
      throw new Error('Failed to download report');
    }
    
    const blob = await response.blob();
    const blobUrl = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = `daily-report-${branchId}-${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(blobUrl);
  },
  downloadReceipt: async (reservationId: string) => {
    const token = typeof window !== 'undefined' ? localStorage.getItem('ros_token') : null;
    const url = `${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api'}/receipts/${reservationId}`;
    
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    
    if (!response.ok) {
      const data = await response.json();
      throw new Error(data.message || 'Failed to download receipt');
    }
    
    const rawBlob = await response.blob();
    const blob = new Blob([rawBlob], { type: 'application/pdf' });
    const blobUrl = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = `receipt-${reservationId.substring(0, 8)}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(blobUrl);
  },
};

export const waitlistAPI = {
  getWaitlist: (branchId: string) => apiRequest(`/waitlist/branches/${branchId}/waitlist`),
  addToWaitlist: (branchId: string, data: any) =>
    apiRequest(`/waitlist/branches/${branchId}/waitlist`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  seatFromWaitlist: (waitlistId: string) =>
    apiRequest(`/waitlist/waitlist/${waitlistId}/seat`, {
      method: 'PATCH',
    }),
  removeFromWaitlist: (waitlistId: string) =>
    apiRequest(`/waitlist/waitlist/${waitlistId}`, {
      method: 'DELETE',
    }),
};
