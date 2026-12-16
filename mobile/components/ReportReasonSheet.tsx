import ActionSheet, { type ActionSheetOption } from './ActionSheet';
import { useLanguage } from './Language';

export type ReportReason = 'Spam' | 'Inappropriate Content' | 'Harassment';

interface ReportReasonSheetProps {
  visible: boolean;
  title: string;
  message?: string;
  onClose: () => void;
  onSelect: (reason: ReportReason) => void;
}

export default function ReportReasonSheet({ visible, title, message, onClose, onSelect }: ReportReasonSheetProps) {
  const { t } = useLanguage();
  const options: ActionSheetOption[] = [
    { text: t('Post.reportSpam'), testID: 'report-reason-spam', onPress: () => onSelect('Spam') },
    { text: t('Post.reportInappropriate'), testID: 'report-reason-inappropriate', onPress: () => onSelect('Inappropriate Content') },
    { text: t('Post.reportHarassment'), testID: 'report-reason-harassment', onPress: () => onSelect('Harassment') },
  ];
  return <ActionSheet visible={visible} title={title} message={message} options={options} onClose={onClose} />;
}
