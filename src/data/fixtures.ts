export const HEADER =
  'Submission ID,Common Name,Scientific Name,Taxonomic Order,Count,State/Province,County,Location ID,Location,Latitude,Longitude,Date,Time,Protocol,Duration (Min),All Obs Reported,Distance Traveled (km),Area Covered (ha),Number of Observers,Breeding Code,Observation Details,Checklist Comments,ML Catalog Numbers';

export const SAMPLE_CSV = [
  HEADER,
  'S100,Great Tit,Parus major,6000,3,SE-M,Malmö,L1,"Ribersborg, Malmö",55.6,12.97,2023-05-01,07:30 AM,eBird - Traveling Count,90,1,2.5,,2,,"singing, male","Cold morning, sunny",',
  'S100,Eurasian Blue Tit,Cyanistes caeruleus,5990,X,SE-M,Malmö,L1,"Ribersborg, Malmö",55.6,12.97,2023-05-01,07:30 AM,eBird - Traveling Count,90,1,2.5,,2,,,"Cold morning, sunny",',
  'S100,Great Tit (major Group),Parus major major,6000,2,SE-M,Malmö,L1,"Ribersborg, Malmö",55.6,12.97,2023-05-01,07:30 AM,eBird - Traveling Count,90,1,2.5,,2,,,"Cold morning, sunny",ML123 ML456',
  'S100,gull sp.,Larus sp.,3000,5,SE-M,Malmö,L1,"Ribersborg, Malmö",55.6,12.97,2023-05-01,07:30 AM,eBird - Traveling Count,90,1,2.5,,2,,,"Cold morning, sunny",',
  'S100,Herring Gull x Lesser Black-backed Gull (hybrid),Larus argentatus x fuscus,3001,1,SE-M,Malmö,L1,"Ribersborg, Malmö",55.6,12.97,2023-05-01,07:30 AM,eBird - Traveling Count,90,1,2.5,,2,,,"Cold morning, sunny",',
  'S100,Herring Gull/Great Black-backed Gull,Larus argentatus/marinus,3002,1,SE-M,Malmö,L1,"Ribersborg, Malmö",55.6,12.97,2023-05-01,07:30 AM,eBird - Traveling Count,90,1,2.5,,2,,,"Cold morning, sunny",',
  'S101,Mallard (Domestic type),Anas platyrhynchos (Domestic type),500,4,SE-M,Malmö,L2,Pildammsparken,55.59,13.0,2023-06-10,06:15 PM,eBird - Stationary Count,30,0,,,1,,,,',
  'S101,Mallard,Anas platyrhynchos,500,12,SE-M,Malmö,L2,Pildammsparken,55.59,13.0,2023-06-10,06:15 PM,eBird - Stationary Count,30,0,,,1,,,,',
  'S102,Great Tit,Parus major,6000,1,SE-AB,Stockholm,L3,Djurgården,59.32,18.11,2022-12-31,,eBird - Casual Observation,,1,,,1,,,,',
  'S103,Western Yellow Wagtail (Western),Motacilla flava flava,7000,2,SE-M,Malmö,L1,"Ribersborg, Malmö",55.6,12.97,2024-04-20,12:00 PM,eBird - Casual Observation,,1,,,1,,,,',
  'S104,Great Tit,Parus major,6000,2,US-NY,New York,L4,"Central Park, New York",40.78,-73.96,2021-10-12,12:05 AM,eBird - Traveling Count,60,1,1.0,,1,,,,',
  'S104,Northern Cardinal,Cardinalis cardinalis,8000,1,US-NY,New York,L4,"Central Park, New York",40.78,-73.96,2021-10-12,12:05 AM,eBird - Traveling Count,60,1,1.0,,1,,,,',
].join('\n');
