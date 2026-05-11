import { getMarketProvider } from '../data/market_providers/provider_factory';
import { getActiveSymbols, getInstrumentConfig } from '../data/instruments';
import { checkNewsBlock } from '../data/news';
import { getConfig } from '../core/config';
import { logger } from '../utils/logger';
import { processNativeSignal, checkAndCloseSignals } from '../services/signal_service';
import { websocketManager } from '../core/websocket_manager';
import { NativeSignal } from '../models/signal';
import { nowMillis, nowSeconds, isKillzoneActive, getActiveKillzone } from '../utils/time_utils';

let isRunning = false;
let lastAnalysisTime = 0;
let analysisCount = 0;

export async function runAnalysis(): Promise<void> {
  if (isRunning) {
    logger.debug('⏭️ Analyse déjà en cours, ignorée');
    return;
  }

  isRunning = true;
  const startTime = nowMillis();

  try {
    const config = getConfig();
    const provider = await getMarketProvider();
    const activeSymbols = getActiveSymbols();

    logger.debug(`🔍 Début analyse sur ${activeSymbols.length} instruments`);

    const quotes = await provider.getQuotes(activeSymbols);
    const currentPrices = new Map<string, number>();
    quotes.forEach((quote, symbol) => {
      currentPrices.set(symbol, quote.price);
    });

    await checkAndCloseSignals(currentPrices);

    for (const symbol of activeSymbols) {
      try {
        const newsCheck = await checkNewsBlock(symbol);

        if (newsCheck.isBlocked) {
          logger.info(`🚫 ${symbol} bloqué par news majeures`);
          continue;
        }

        const candles5m = await provider.getCandles(symbol, '5m', 200);
        const candles15m = await provider.getCandles(symbol, '15m', 200);
        const candles1h = await provider.getCandles(symbol, '1h', 200);
        const candles4h = await provider.getCandles(symbol, '4h', 200);

        if (candles5m.length < 50) {
          logger.debug(`⚠️ Pas assez de bougies pour ${symbol} (${candles5m.length})`);
          continue;
        }

        const instrumentConfig = getInstrumentConfig(symbol);
        const killzoneActive = isKillzoneActive();
        const activeKillzone = getActiveKillzone();

        logger.debug(
          `📊 ${symbol}: ${candles5m.length} bougies 5m, killzone: ${activeKillzone || 'inactive'}`
        );

      } catch (err) {
        logger.error(`❌ Erreur analyse ${symbol}:`);
        logger.error(err instanceof Error ? err.message : String(err));
      }
    }

    analysisCount++;
    lastAnalysisTime = nowMillis() - startTime;

    logger.info(
      `✅ Analyse #${analysisCount} terminée en ${lastAnalysisTime}ms`
    );

    websocketManager.broadcastStatusUpdate({
      status: 'RUNNING',
      message: `Analyse #${analysisCount} terminée en ${lastAnalysisTime}ms`,
      nextAnalysisIn: config.analysisIntervalSeconds,
      activeSignals: 0,
      connectedClients: websocketManager.getClientCount(),
    });

  } catch (err) {
    logger.error('❌ Erreur lors de l\'analyse:');
    logger.error(err instanceof Error ? err.message : String(err));

    websocketManager.broadcastStatusUpdate({
      status: 'ERROR',
      message: 'Erreur d\'analyse',
      nextAnalysisIn: 0,
      activeSignals: 0,
      connectedClients: websocketManager.getClientCount(),
    });
  } finally {
    isRunning = false;
  }
}

export function getGeneratorStats() {
  return {
    isRunning,
    lastAnalysisTime,
    analysisCount,
  };
}