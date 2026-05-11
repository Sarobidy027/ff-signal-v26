import { MarketDataProvider } from './base_provider';
import { YahooFinanceProvider } from './yahoo_finance';
import { AlphaVantageProvider } from './alpha_vantage';
import { ForexProvider } from './forex_provider';
import { getConfig } from '../../core/config';
import { logger } from '../../utils/logger';

let activeProvider: MarketDataProvider | null = null;

export async function getMarketProvider(): Promise < MarketDataProvider > {
  if (activeProvider) {
    return activeProvider;
  }
  
  const config = getConfig();
  
  const primaryProviders: MarketDataProvider[] = [];
  
  switch (config.dataProvider) {
    case 'yahoo':
      primaryProviders.push(new YahooFinanceProvider());
      break;
    case 'alpha_vantage':
      primaryProviders.push(new AlphaVantageProvider());
      break;
  }
  
  primaryProviders.push(new ForexProvider());
  
  for (const provider of primaryProviders) {
    const isAvailable = await provider.isAvailable();
    if (isAvailable) {
      activeProvider = provider;
      logger.info(`✅ Provider de marché actif: ${provider.name}`);
      return provider;
    } else {
      logger.warn(`⚠️ Provider ${provider.name} indisponible`);
    }
  }
  
  logger.error('❌ Aucun provider disponible, utilisation du provider forex par défaut');
  activeProvider = new ForexProvider();
  return activeProvider;
}

export function resetProvider(): void {
  activeProvider = null;
}