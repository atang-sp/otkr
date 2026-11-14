import React from 'react';
import { FlashList, FlashListProps } from '@shopify/flash-list';

interface PostListProps<T> extends Omit<FlashListProps<T>, 'data' | 'renderItem'> {
  data: T[];
  renderItem: (info: { item: T; index: number }) => React.ReactElement | null;
  numColumns?: number;
}

export function PostList<T>({ 
  data, 
  renderItem, 
  numColumns = 1, 
  ...props 
}: PostListProps<T>) {
  
  return (
    <FlashList
      data={data}
      numColumns={numColumns}
      renderItem={renderItem}
      keyExtractor={(item, index) => String((item as { id?: string }).id ?? index)}
      contentContainerStyle={{ paddingBottom: 88 }}
      {...props}
    />
  );
}
