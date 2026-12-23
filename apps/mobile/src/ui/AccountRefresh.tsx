import { useState } from 'react';
import { RefreshControl } from 'react-native';

import { useAccount } from '@/account/AccountProvider';
import { colors } from '@/theme';

// Pull-to-refresh for screens built from the account. Live updates replace the need for it later.
export function AccountRefresh() {
  const { refresh } = useAccount();
  const [refreshing, setRefreshing] = useState(false);

  async function onRefresh() {
    setRefreshing(true);
    try {
      await refresh();
    } finally {
      setRefreshing(false);
    }
  }

  return <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brand} />;
}
