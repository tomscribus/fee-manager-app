import { Component, type ReactNode } from 'react';

type Props = { children: ReactNode };
type State = { error: Error | null };

// Filet de dernier recours : sans ça, le moindre throw au rendu (ligne API malformée,
// statut inconnu, import pdfmake KO…) donne un ÉCRAN BLANC sans recours — potentiellement
// en plein flux de paiement/acceptation. Ici on affiche un fallback avec « Recharger ».
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error('Erreur de rendu interceptée :', error);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-gray-50 p-8">
          <div className="max-w-md text-center space-y-4">
            <p className="text-lg font-semibold text-gray-800">Une erreur est survenue</p>
            <p className="text-sm text-gray-500">
              L'affichage a rencontré un problème. Recharge la page ; si ça persiste, signale-le.
            </p>
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-sm font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
            >
              Recharger
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
