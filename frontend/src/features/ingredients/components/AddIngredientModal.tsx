import { Modal } from '../../../components/ui/Modal';
import IngredientForm, {
  type IngredientFormValues,
} from './IngredientForm';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSave: (values: IngredientFormValues) => void | Promise<void>;
  initialValues?: IngredientFormValues;
}

export default function AddIngredientModal({
  isOpen,
  onClose,
  onSave,
  initialValues,
}: Props) {
  const isEditing = Boolean(initialValues);

  const handleSubmit = async (values: IngredientFormValues) => {
    try {
      await onSave(values);
      onClose();
    } catch (err) {
      console.error('Не удалось сохранить ингредиент:', err);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? 'Редактировать ингредиент' : 'Новый ингредиент'}
      maxWidth="lg"
    >
      <IngredientForm
        initialValues={initialValues}
        onSubmit={handleSubmit}
        onCancel={onClose}
      />
    </Modal>
  );
}