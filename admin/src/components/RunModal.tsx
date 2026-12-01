import { Button, Modal } from '@strapi/design-system';
import { useIntl } from 'react-intl';

import type { Run } from '../api';
import { getTranslation } from '../utils/getTranslation';

interface Props {
  run: Run | null;
  onClose: () => void;
}

export const RunModal = ({ run, onClose }: Props) => {
  const { formatMessage } = useIntl();
  if (!run) return null;
  return (
    <Modal.Root open onOpenChange={(open: boolean) => !open && onClose()}>
      <Modal.Content>
        <Modal.Header>
          <Modal.Title>{formatMessage({ id: getTranslation('modal.title') }, { id: run.id })}</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'monospace', fontSize: '1.2rem', margin: 0 }}>
            {JSON.stringify(run, null, 2)}
          </pre>
        </Modal.Body>
        <Modal.Footer>
          <Button onClick={onClose}>{formatMessage({ id: getTranslation('modal.close') })}</Button>
        </Modal.Footer>
      </Modal.Content>
    </Modal.Root>
  );
};
