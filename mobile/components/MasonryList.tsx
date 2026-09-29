import React, { useMemo } from 'react';
import { View, ScrollView, ScrollViewProps } from 'react-native';

interface MasonryListProps<T> extends ScrollViewProps {
  data: T[];
  renderItem: (item: T, index: number) => React.ReactNode;
  numColumns?: number;
  ListHeaderComponent?: React.ReactNode;
  ListEmptyComponent?: React.ReactNode;
}

export function MasonryList<T>({ 
  data, 
  renderItem, 
  numColumns = 2, 
  ListHeaderComponent, 
  ListEmptyComponent,
  ...scrollViewProps 
}: MasonryListProps<T>) {
  
  const columns = useMemo(() => {
    const cols: T[][] = Array.from({ length: numColumns }, () => []);
    data.forEach((item, index) => {
      cols[index % numColumns].push(item);
    });
    return cols;
  }, [data, numColumns]);

  if (!data || data.length === 0) {
    return (
      <ScrollView {...scrollViewProps}>
        {ListHeaderComponent}
        {ListEmptyComponent}
      </ScrollView>
    );
  }

  return (
    <ScrollView {...scrollViewProps}>
      {ListHeaderComponent}
      <View style={{ flexDirection: 'row', paddingHorizontal: 2 }}>
        {columns.map((colData, colIndex) => (
          <View key={colIndex} style={{ flex: 1, paddingHorizontal: 2 }}>
            {colData.map((item, itemIndex) => {
              const originalIndex = itemIndex * numColumns + colIndex;
              return (
                <View key={originalIndex} style={{ marginBottom: 4 }}>
                  {renderItem(item, originalIndex)}
                </View>
              );
            })}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}
