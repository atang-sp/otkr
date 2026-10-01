import React from 'react';
import { View } from 'react-native';
import { FlashList, FlashListProps } from '@shopify/flash-list';

interface MasonryListProps<T> extends Omit<FlashListProps<T>, 'data' | 'renderItem'> {
  data: T[];
  renderItem: (info: { item: T; index: number }) => React.ReactElement | null;
  numColumns?: number;
}

export function MasonryList<T>({ 
  data, 
  renderItem, 
  numColumns = 2, 
  ...props 
}: MasonryListProps<T>) {
  
  if (!data || data.length === 0) {
    return (
      <View style={{ flex: 1 }}>
        {props.ListHeaderComponent as React.ReactNode}
        {props.ListEmptyComponent as React.ReactNode}
      </View>
    );
  }

  return (
    <FlashList
      data={data}
      numColumns={numColumns}
      renderItem={renderItem}
      contentContainerStyle={{ paddingHorizontal: 2 }}
      {...props}
    />
  );
}
